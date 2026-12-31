import http from 'node:http';
import { LaunchError } from './launcher';
import { localAddress, MODEL_NAME } from './model-connection';

// Asks an Ollama on this computer which models it has. All three calls only read metadata: none of them loads a model.
export const DEFAULT_ADDRESS = 'http://127.0.0.1:11434';
const MAX_BYTES = 8 * 1024 * 1024, MAX_MODELS = 100;
// Claude Code's own instructions already take more than 12,000 tokens. Ollama recommends at least 64k for it.
const SMALLEST = 32768, RECOMMENDED = 65536, SIZES = [SMALLEST, RECOMMENDED, 131072, 262144];

export interface OllamaModel { name: string; bytes: number; detail: string; loaded: boolean; contexts: number[]; context: number; problem: string; note: string }
export interface OllamaList { address: string; models: OllamaModel[]; loaded: { name: string; address: string }[] }
type Json = Record<string, unknown>;
const isRecord = (value: unknown): value is Json => !!value && typeof value === 'object' && !Array.isArray(value);
const count = (value: unknown): number => typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : 0;

function ask(address: string, path: string, body?: unknown): Promise<Json> {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? undefined : JSON.stringify(body);
    // http.request follows no redirect and uses no proxy, so the request cannot leave this computer.
    const request = http.request(address + path, { method: payload ? 'POST' : 'GET', agent: false, signal: AbortSignal.timeout(8000), headers: payload ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) } : {} }, response => {
      if (response.statusCode !== 200) { response.resume(); reject(new Error('status')); return; }
      const chunks: Buffer[] = []; let size = 0;
      response.on('data', (chunk: Buffer) => { size += chunk.length; if (size > MAX_BYTES) request.destroy(new Error('size')); else chunks.push(chunk); });
      response.on('error', reject);
      response.on('end', () => { try { const data: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8')); if (isRecord(data)) resolve(data); else reject(new Error('shape')); } catch (error) { reject(error); } });
    });
    request.on('error', reject); request.end(payload);
  });
}
const entries = (data: Json | null): Json[] => Array.isArray(data?.models) ? data.models.filter(isRecord) : [];
const nameOf = (entry: Json): string => typeof entry.name === 'string' && MODEL_NAME.test(entry.name) ? entry.name : '';
const short = (value: unknown): string => typeof value === 'string' && /^[\w.]{1,20}$/.test(value) ? value : '';

function describe(entry: Json, show: Json | null, running: Json | undefined): OllamaModel {
  const name = nameOf(entry), info = isRecord(show?.model_info) ? show.model_info : {}, details = isRecord(entry.details) ? entry.details : {};
  const capabilities = Array.isArray(show?.capabilities) ? show.capabilities : null;
  const most = count(Object.entries(info).find(([key]) => /^[^.]+\.context_length$/.test(key))?.[1]), now = count(running?.context_length);
  const contexts = [...new Set([...SIZES, now, most])].filter(size => size >= SMALLEST && (!most || size <= most)).sort((a, b) => a - b);
  const problem = entry.remote_host || entry.remote_model || /[:-]cloud$/.test(name) ? 'Runs on Ollama\'s servers, not on this computer.'
    : capabilities && !capabilities.includes('completion') ? 'Not a chat model.'
    : capabilities && !capabilities.includes('tools') ? 'Cannot use tools, which Claude Code needs.'
    : !contexts.length ? 'Its context window is too small for Claude Code.' : '';
  const notes = [problem || capabilities ? '' : 'Ollama did not say whether it can use tools, which Claude Code needs.',
    now && now < SMALLEST ? `Loaded with a context length of only ${now} tokens, which is too small for Claude Code.` : ''];
  return { name, bytes: count(entry.size), detail: [short(details.parameter_size), short(details.quantization_level)].filter(Boolean).join(', '), loaded: Boolean(running), contexts, context: contexts.includes(now) ? now : contexts.includes(RECOMMENDED) ? RECOMMENDED : contexts.at(-1) ?? 0, problem, note: notes.filter(Boolean).join(' ') };
}
export async function listModels(value: unknown, usual = DEFAULT_ADDRESS): Promise<OllamaList> {
  const address = localAddress(value);
  if (!address) throw new LaunchError('Enter an address on this computer, for example http://127.0.0.1:11434.');
  let tags: Json;
  try { tags = await ask(address, '/api/tags'); } catch { throw new LaunchError(`No Ollama answered at ${address}. Start Ollama or check the port.`); }
  const running = entries(await ask(address, '/api/ps').catch(() => null));
  const found = entries(tags).filter(nameOf).slice(0, MAX_MODELS), models: OllamaModel[] = [];
  for (let start = 0; start < found.length; start += 4) models.push(...await Promise.all(found.slice(start, start + 4).map(async entry =>
    describe(entry, await ask(address, '/api/show', { model: nameOf(entry) }).catch(() => null), running.find(item => item.name === entry.name)))));
  const loaded = running.filter(nameOf).map(item => ({ name: nameOf(item), address }));
  // A second Ollama uses the same graphics memory, so models loaded in the usual one matter too.
  if (address !== usual) loaded.push(...entries(await ask(usual, '/api/ps').catch(() => null)).filter(nameOf).map(item => ({ name: nameOf(item), address: usual })));
  return { address, models: models.sort((a, b) => a.name < b.name ? -1 : 1), loaded };
}
export function memoryWarnings(list: OllamaList, model: OllamaModel): string[] {
  const others = list.loaded.filter(item => item.name !== model.name || item.address !== list.address).map(item => item.address === list.address ? item.name : `${item.name} (${item.address})`);
  const warnings: string[] = [];
  if (model.loaded) warnings.push(`${model.name} is loaded right now, so another program may be using it. Both would share it, and Ollama may reload it if they need different context lengths.`);
  if (others.length) warnings.push(`Loaded right now: ${others.join(', ')}. When Claude Code starts ${model.name}, Ollama may unload or slow down what is running, if memory is short.`);
  return warnings;
}
