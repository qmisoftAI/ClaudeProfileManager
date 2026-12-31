// Which model Claude Code uses in one project. Only the settings below belong to this app; everything else in the file is kept.
export interface LocalModel { address: string; model: string; context: number }
export type Connection = { kind: 'claude' } | { kind: 'custom' } | { kind: 'local'; address: string; model: string };

type Json = Record<string, unknown>;
const isRecord = (value: unknown): value is Json => !!value && typeof value === 'object' && !Array.isArray(value);
// Every model role gets the local model, so that no background task asks for a Claude model the local server does not have.
const MODEL_KEYS = ['ANTHROPIC_MODEL', 'ANTHROPIC_DEFAULT_OPUS_MODEL', 'ANTHROPIC_DEFAULT_SONNET_MODEL', 'ANTHROPIC_DEFAULT_HAIKU_MODEL', 'ANTHROPIC_DEFAULT_FABLE_MODEL', 'CLAUDE_CODE_SUBAGENT_MODEL'];
export const CONNECTION_KEYS = ['ANTHROPIC_BASE_URL', 'ANTHROPIC_AUTH_TOKEN', 'ANTHROPIC_API_KEY', ...MODEL_KEYS, 'CLAUDE_CODE_MAX_CONTEXT_TOKENS'];
// Ollama's documented placeholder. It is not a secret: a local Ollama does not check it. It keeps the Claude login from being sent.
const PLACEHOLDER = 'ollama';
export const MODEL_NAME = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,199}$/;

// Only this computer: a project must not send its contents to another machine under the name "local".
export function localAddress(value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim() || value.length > 100) return null;
  let url: URL;
  try { url = new URL(value.includes('://') ? value.trim() : `http://${value.trim()}`); } catch { return null; }
  if (url.protocol !== 'http:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) return null;
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)) return null;
  return `http://${url.hostname === 'localhost' ? '127.0.0.1' : url.hostname}:${url.port || '11434'}`;
}
export function readConnection(settings: unknown): Connection {
  const env = isRecord(settings) ? settings.env : undefined;
  if (!isRecord(env) || !CONNECTION_KEYS.some(key => Object.hasOwn(env, key))) return { kind: 'claude' };
  const address = localAddress(env.ANTHROPIC_BASE_URL), model = env.ANTHROPIC_MODEL;
  if (!address || env.ANTHROPIC_AUTH_TOKEN !== PLACEHOLDER || typeof model !== 'string' || !MODEL_NAME.test(model)) return { kind: 'custom' };
  return { kind: 'local', address, model };
}
export function connectionEnv(local: LocalModel): Record<string, string> {
  return { ANTHROPIC_BASE_URL: local.address, ANTHROPIC_AUTH_TOKEN: PLACEHOLDER, ANTHROPIC_API_KEY: '', ...Object.fromEntries(MODEL_KEYS.map(key => [key, local.model])), CLAUDE_CODE_MAX_CONTEXT_TOKENS: String(local.context) };
}
export function parseSettings(text: string): Json | null {
  try { const data: unknown = JSON.parse(text.replace(/^\uFEFF/, '')); return isRecord(data) && (data.env === undefined || isRecord(data.env)) ? data : null; } catch { return null; }
}
// Returns the new text of the file, or null if it already is as wanted. The caller has checked that the connection is not a custom one.
export function withConnection(text: string, local: LocalModel | null): string | null {
  const data = parseSettings(text);
  if (!data) throw new Error('Unreadable settings');
  const before = JSON.stringify(data), env: Json = { ...(data.env as Json | undefined) };
  const wanted = local ? connectionEnv(local) : {};
  for (const key of CONNECTION_KEYS) if (Object.hasOwn(wanted, key)) env[key] = wanted[key]; else delete env[key];
  if (Object.keys(env).length || (isRecord(data.env) && !Object.keys(data.env).length)) data.env = env; else delete data.env;
  if (JSON.stringify(data) === before) return null;
  const result = `${JSON.stringify(data, null, /^([\t ]+)"/m.exec(text)?.[1] ?? 2)}\n`;
  return text.includes('\r\n') ? result.replace(/\n/g, '\r\n') : result;
}
