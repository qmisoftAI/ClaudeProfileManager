import { constants } from 'node:fs';
import { open, lstat, realpath } from 'node:fs/promises';
import path from 'node:path';
import { inspectPath } from './diagnostics';
import { readConnection } from './model-connection';

export interface SettingField { name: string; value: string }
export interface SettingsFilePreview {
  file: string;
  state: 'read' | 'missing' | 'unavailable' | 'unsafe-path' | 'too-large' | 'invalid-json';
  fields: SettingField[];
  omittedTopLevelFields: number;
}
const MAX_BYTES = 64 * 1024;
const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);

// Deliberately finite display allowlists: unknown/custom strings are never echoed.
export function projectSettings(data: unknown): Pick<SettingsFilePreview, 'fields' | 'omittedTopLevelFields'> {
  if (!isRecord(data)) throw new Error('Invalid settings object');
  const fields: SettingField[] = [];
  const shown = new Set<string>();
  const scalar = (name: string, value: unknown, allowed?: string[]) => {
    fields.push({ name, value: allowed ? (typeof value === 'string' && allowed.includes(value) ? value : 'Custom or unsupported value hidden') : typeof value === 'boolean' ? String(value) : 'Custom or unsupported value hidden' });
  };
  if (Object.hasOwn(data, 'model')) {
    shown.add('model'); scalar('model', data.model, ['default', 'sonnet', 'opus', 'haiku', 'opusplan', 'sonnet[1m]', 'opus[1m]']);
  }
  for (const key of ['disableAllHooks', 'enableAllProjectMcpServers', 'respectGitignore']) {
    if (Object.hasOwn(data, key)) { shown.add(key); scalar(key, data[key]); }
  }
  if (isRecord(data.permissions)) {
    shown.add('permissions');
    if (Object.hasOwn(data.permissions, 'defaultMode')) scalar('permissions.defaultMode', data.permissions.defaultMode, ['default', 'acceptEdits', 'plan', 'dontAsk', 'bypassPermissions', 'auto']);
    for (const key of ['allow', 'ask', 'deny']) if (Object.hasOwn(data.permissions, key)) fields.push({ name: `permissions.${key}`, value: Array.isArray(data.permissions[key]) ? `${data.permissions[key].length} rules (contents hidden)` : 'Unsupported value hidden' });
  }
  for (const key of ['hooks', 'mcpServers']) if (Object.hasOwn(data, key)) {
    shown.add(key); fields.push({ name: key, value: isRecord(data[key]) ? `${Object.keys(data[key]).length} entries (names and contents hidden)` : 'Unsupported value hidden' });
  }
  if (Object.hasOwn(data, 'apiKeyHelper')) { shown.add('apiKeyHelper'); fields.push({ name: 'API-key helper', value: 'Present (command hidden; never executed)' }); }
  // Says that a project does not use Claude, without showing the address or model name.
  const connection = readConnection(data);
  if (connection.kind !== 'claude') fields.push({ name: 'Model', value: connection.kind === 'local' ? 'Local model on this computer, not Claude' : 'Own connection or model settings (hidden)' });
  return { fields, omittedTopLevelFields: Object.keys(data).filter(key => !shown.has(key)).length };
}

async function previewFile(folder: string, relative: string): Promise<SettingsFilePreview> {
  const result: SettingsFilePreview = { file: relative, state: 'unavailable', fields: [], omittedTopLevelFields: 0 };
  const target = path.join(folder, ...relative.split('/'));
  const state = await inspectPath(target);
  if (state !== 'present') { result.state = state === 'missing' ? 'missing' : state === 'link-skipped' ? 'unsafe-path' : 'unavailable'; return result; }
  let handle;
  try {
    // 64-bit file identifiers lose precision as numbers, so two different files could compare as equal.
    const before = await lstat(target, { bigint: true });
    if (!before.isFile()) { result.state = 'unsafe-path'; return result; }
    if (before.size > MAX_BYTES) { result.state = 'too-large'; return result; }
    const resolved = await realpath(target);
    if (path.relative(await realpath(folder), resolved) !== path.join(...relative.split('/'))) { result.state = 'unsafe-path'; return result; }
    handle = await open(target, constants.O_RDONLY | (constants.O_NOFOLLOW || 0));
    const stat = await handle.stat({ bigint: true });
    if (!stat.isFile() || stat.ino !== before.ino || stat.dev !== before.dev) { result.state = 'unsafe-path'; return result; }
    const buffer = Buffer.alloc(MAX_BYTES + 1);
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
    if (bytesRead > MAX_BYTES) { result.state = 'too-large'; return result; }
    const after = await handle.stat({ bigint: true });
    const pathAfter = await lstat(target, { bigint: true });
    if (after.size !== before.size || after.mtimeNs !== before.mtimeNs || pathAfter.ino !== stat.ino || pathAfter.dev !== stat.dev || await inspectPath(target) !== 'present' || await realpath(target) !== resolved) return result;
    let data: unknown;
    try { data = JSON.parse(buffer.subarray(0, bytesRead).toString('utf8').replace(/^\uFEFF/, '')); }
    catch { result.state = 'invalid-json'; return result; }
    if (!isRecord(data)) { result.state = 'invalid-json'; return result; }
    Object.assign(result, projectSettings(data)); result.state = 'read'; return result;
  } catch { return result; }
  finally { await handle?.close(); }
}

export async function inspectProjectSettings(folder: string): Promise<{ files: SettingsFilePreview[] }> {
  // Only these project-relative files may be opened. No user/global credential file is read.
  return { files: await Promise.all(['.claude/settings.json', '.claude/settings.local.json'].map(relative => previewFile(folder, relative))) };
}
