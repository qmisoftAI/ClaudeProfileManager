import { randomUUID } from 'node:crypto';
import { lstat, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { inspectPath } from './diagnostics';
import { LaunchError } from './launcher';
import { parseSettings, readConnection, withConnection, CONNECTION_KEYS, connectionEnv, type Connection, type LocalModel } from './model-connection';
import { listRules, readText, replaceText } from './rules-sync';
import { createFile, planSettings, SETTINGS_FILES, type Protected } from './settings-create';

// Prepares one project folder for the Claude Code extension of VS Code. Nothing outside that folder is changed.
const { SHARED, LOCAL, IGNORE } = SETTINGS_FILES, EXTENSIONS = '.vscode/extensions.json';
export const EXTENSION = 'anthropic.claude-code';

export interface ProjectItem { file: string; action: 'new' | 'change'; text: string; note: string; required: boolean }
export interface ProjectPlan { id: string; folder: string; items: ProjectItem[]; notices: string[]; writes: Map<string, { before: string | null; after: string }> }
export interface ProjectResult { written: string[]; failed: string[] }

async function readSettings(folder: string, file: string): Promise<{ text: string | null; data: Record<string, unknown> | null }> {
  const read = await readText(folder, file);
  if (read.state === 'missing') return { text: null, data: {} };
  return read.state === 'ok' ? { text: read.text, data: parseSettings(read.text) } : { text: null, data: null };
}
// The personal file wins over the shared one, as in Claude Code.
export async function projectConnection(folder: string): Promise<Connection> {
  const local = await readSettings(folder, LOCAL), shared = await readSettings(folder, SHARED);
  if (!local.data || !shared.data) return { kind: 'custom' };
  const own = readConnection(local.data);
  return own.kind === 'claude' && readConnection(shared.data).kind !== 'claude' ? { kind: 'custom' } : own;
}
export async function planProject(folder: string, guard: Protected, model: LocalModel | null): Promise<ProjectPlan> {
  const base = await planSettings(folder, guard);
  const plan: ProjectPlan = { id: randomUUID(), folder, items: [], notices: [...base.notices], writes: new Map() };
  for (const { file, text, note } of base.items) { plan.items.push({ file, action: 'new', text, note, required: false }); plan.writes.set(file, { before: null, after: text }); }

  const local = await readSettings(folder, LOCAL), shared = await readSettings(folder, SHARED);
  const current = local.data ? readConnection(local.data) : null;
  if (!current || current.kind === 'custom') {
    const reason = current ? '.claude/settings.local.json already has its own connection or model settings, which this app did not write.' : '.claude/settings.local.json cannot be read as settings.';
    if (model) throw new LaunchError(`${reason} Change them there first. Nothing was changed.`);
    plan.notices.push(`${reason} It is left as it is, so this project may not use your normal Claude login.`);
  } else {
    const text = plan.writes.get(LOCAL)?.after ?? local.text!, after = withConnection(text, model);
    if (after !== null) {
      const item = plan.items.find(entry => entry.file === LOCAL);
      if (item) Object.assign(item, { text: after, required: true });
      else plan.items.push({
        // Only this app's own lines are shown: the rest of an existing file may hold private values.
        file: LOCAL, action: 'change', required: true, text: model ? Object.entries(connectionEnv(model)).map(([key, value]) => `${key} = ${JSON.stringify(value)}`).join('\n') : `Removed: ${CONNECTION_KEYS.join(', ')}`,
        note: model ? 'Adds these values under "env". Everything else in the file is kept.' : 'Takes the local model out again, so that this project uses your normal Claude login. Everything else in the file is kept.'
      });
      const own = plan.items.find(entry => entry.file === LOCAL)!;
      if (model) own.note = `${own.note} Only you use the local model: this file is personal and stays out of git.`;
      plan.writes.set(LOCAL, { before: local.text, after });
      const ignore = plan.items.find(entry => entry.file === IGNORE); if (ignore) ignore.required = true;
    }
  }
  if (!shared.data) plan.notices.push('.claude/settings.json cannot be read as settings. It is left as it is.');
  else if (readConnection(shared.data).kind !== 'claude') plan.notices.push('.claude/settings.json, which is shared with the project, also has connection or model settings. It is left as it is, and they apply where your personal file sets nothing.');

  const extensions = await readText(folder, EXTENSIONS);
  if (extensions.state === 'missing' && ['missing', 'present'].includes(await inspectPath(path.join(folder, '.vscode')))) {
    const after = `${JSON.stringify({ recommendations: [EXTENSION] }, null, 2)}\n`;
    plan.items.push({ file: EXTENSIONS, action: 'new', text: after, note: 'VS Code then offers Anthropic\'s Claude Code extension to everyone who opens this project. It installs nothing by itself. Normally committed to git.', required: false });
    plan.writes.set(EXTENSIONS, { before: null, after });
  } else if (extensions.state !== 'ok' || !extensions.text.toLowerCase().includes(EXTENSION)) plan.notices.push(`.vscode/extensions.json is left as it is. If VS Code does not have the extension yet, install "${EXTENSION}" there.`);
  return plan;
}
export const projectView = ({ id, items, notices }: ProjectPlan): Pick<ProjectPlan, 'id' | 'items' | 'notices'> => ({ id, items, notices });

export async function applyProject(plan: ProjectPlan, files: unknown, guard: Protected): Promise<ProjectResult> {
  if (!Array.isArray(files) || files.some(file => !plan.writes.has(file as string))) throw new LaunchError('Open the setup again.');
  const wanted = new Set<string>([...files as string[], ...plan.items.filter(item => item.required).map(item => item.file)]);
  // The personal file never goes without its ignore file, which is written first.
  if (wanted.has(LOCAL) && plan.writes.has(IGNORE)) wanted.add(IGNORE);
  if (!wanted.size) throw new LaunchError('Tick at least one file.');
  await planSettings(plan.folder, guard); // Repeats every check of the folder.
  const result: ProjectResult = { written: [], failed: [] };
  for (const file of [IGNORE, SHARED, LOCAL, EXTENSIONS]) {
    const write = plan.writes.get(file);
    if (!write || !wanted.has(file)) continue;
    if (file === LOCAL && result.failed.includes(IGNORE)) { result.failed.push(file); continue; }
    try {
      if (write.before !== null) await replaceText(plan.folder, file, write.before, write.after);
      else {
        const parent = path.join(plan.folder, path.dirname(file));
        await mkdir(parent, { recursive: true });
        if (await inspectPath(parent) !== 'present' || !(await lstat(parent)).isDirectory()) throw new Error('Unsafe folder');
        await createFile(plan.folder, file, write.after);
      }
      result.written.push(file);
    } catch { result.failed.push(file); }
  }
  return result;
}

export interface ProjectInfo { folder: string; connection: Connection; instructions: string[]; ruleFiles: number }
// What the standard files of a project say. Only names and the model are read out, no rule text.
export async function projectInfo(folder: string): Promise<ProjectInfo> {
  const instructions: string[] = [];
  for (const file of ['CLAUDE.md', '.claude/CLAUDE.md', 'CLAUDE.local.md']) if (await inspectPath(path.join(folder, ...file.split('/'))) === 'present') instructions.push(file);
  const rules = await listRules(folder, '.claude/rules').catch(() => null);
  return { folder, connection: await projectConnection(folder), instructions, ruleFiles: rules?.files.length ?? 0 };
}
