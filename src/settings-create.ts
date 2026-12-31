import { randomUUID } from 'node:crypto';
import { lstat, mkdir, open, realpath, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { inspectPath } from './diagnostics';
import { LaunchError } from './launcher';
import { readText, visible } from './rules-sync';

// Creates missing Claude Code project settings with fixed starter content. Existing files are never changed.
// The content is the same for everyone: no account, name, path or token may ever be added to it.
const SHARED = '.claude/settings.json', LOCAL = '.claude/settings.local.json', IGNORE = '.claude/.gitignore';
export const SETTINGS_FILES = { SHARED, LOCAL, IGNORE } as const;
const SCHEMA = 'https://json.schemastore.org/claude-code-settings.json';
const json = (value: unknown): string => `${JSON.stringify(value, null, 2)}\n`;
const STARTERS = [
  { file: SHARED, text: json({ $schema: SCHEMA, permissions: { deny: ['Read(.env)', 'Read(.env.*)'] } }), note: 'Shared with everyone who works on the project, and normally committed to git. The two rules stop Claude\'s file tools from opening .env files, which often hold passwords. This also covers files such as .env.example. Some shell commands can still read them.' },
  { file: LOCAL, text: json({ $schema: SCHEMA, permissions: { allow: [] } }), note: 'Only for you, in this project. It starts empty; Claude Code adds commands here when you choose not to be asked again.' },
  { file: IGNORE, text: 'settings.local.json\n', note: 'Keeps your personal file out of git. It is created together with settings.local.json.' }
] as const;

export interface CreateItem { file: string; text: string; note: string }
export interface CreatePlan { id: string; folder: string; items: CreateItem[]; notices: string[] }
export interface CreateResult { created: string[]; failed: string[] }
export interface Protected { normal: string[]; data: string }

const inside = (parent: string, child: string): boolean => { const relative = path.relative(parent, child); return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative)); };
const real = async (target: string): Promise<string> => { try { return await realpath(target); } catch { return path.resolve(target); } };
// The settings of the user's own Claude login and of the added accounts are not project settings.
export function protectedFolders(data: string, env: Record<string, string | undefined> = process.env, home = os.homedir()): Protected {
  const own = env.CLAUDE_CONFIG_DIR;
  return { data, normal: [path.join(home, '.claude'), ...(own && path.isAbsolute(own) ? [own] : [])] };
}
async function checkFolder(folder: string, guard: Protected): Promise<void> {
  if (await inspectPath(folder) !== 'present' || !(await lstat(folder)).isDirectory()) throw new LaunchError('This folder is linked or cannot be used. Choose the real project folder.');
  const chosen = await real(folder), settings = path.join(chosen, '.claude');
  for (const normal of guard.normal) {
    const target = await real(normal);
    if (inside(target, chosen) || inside(target, settings)) throw new LaunchError('This folder holds the settings of your own Claude login, not of a project. Choose a project folder.');
  }
  if (inside(await real(guard.data), chosen)) throw new LaunchError('This folder belongs to this app. Choose a project folder.');
  if (path.basename(chosen).toLowerCase() === '.claude') throw new LaunchError('Choose the project folder itself, not its .claude folder.');
}

export async function planSettings(folder: string, guard: Protected): Promise<CreatePlan> {
  await checkFolder(folder, guard);
  const parent = await inspectPath(path.join(folder, '.claude'));
  if (parent !== 'missing' && (parent !== 'present' || !(await lstat(path.join(folder, '.claude'))).isDirectory())) throw new LaunchError('The .claude folder of this project is linked or cannot be used.');
  const missing = new Set<string>();
  for (const { file } of STARTERS) if (await inspectPath(path.join(folder, ...file.split('/'))) === 'missing') missing.add(file);
  const notices: string[] = [];
  if (missing.has(LOCAL) && !missing.has(IGNORE)) {
    const read = await readText(folder, IGNORE);
    if (read.state !== 'ok' || !read.text.split(/\r?\n/).some(line => ['settings.local.json', '/settings.local.json', '*'].includes(line.trim()))) notices.push('.claude/.gitignore already exists and is not changed. Add the line settings.local.json to it, so that your personal file stays out of git.');
  }
  // The ignore file has no purpose of its own here, so it is only offered with the personal file.
  const items = STARTERS.filter(({ file }) => missing.has(file) && (file !== IGNORE || missing.has(LOCAL))).map(item => ({ ...item }));
  return { id: randomUUID(), folder, items, notices };
}
export const planView = (plan: CreatePlan): CreatePlan => ({ ...plan, folder: visible(plan.folder) });

export async function createFile(folder: string, file: string, text: string): Promise<void> {
  const target = path.join(folder, ...file.split('/'));
  // 'wx' fails if anything already has this name, so nothing can be overwritten.
  const handle = await open(target, 'wx');
  let complete = false;
  try { await handle.writeFile(text); complete = true; }
  finally { await handle.close(); if (!complete) await rm(target, { force: true }); }
}
export async function createSettings(plan: CreatePlan, files: unknown, guard: Protected): Promise<CreateResult> {
  if (!Array.isArray(files) || !files.length || files.some(file => !plan.items.some(item => item.file === file))) throw new LaunchError('Tick at least one file to create.');
  const wanted = new Set<string>(files);
  // The personal file never goes without its ignore file, which is written first.
  if (wanted.has(LOCAL) && plan.items.some(item => item.file === IGNORE)) wanted.add(IGNORE);
  await checkFolder(plan.folder, guard);
  const parent = path.join(plan.folder, '.claude');
  try { await mkdir(parent); } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw new LaunchError('The .claude folder could not be created. Nothing was changed.'); }
  if (await inspectPath(parent) !== 'present' || !(await lstat(parent)).isDirectory()) throw new LaunchError('The .claude folder of this project is linked or cannot be used. Nothing was changed.');
  const result: CreateResult = { created: [], failed: [] };
  for (const { file, text } of [...plan.items].sort((a, b) => Number(b.file === IGNORE) - Number(a.file === IGNORE))) {
    if (!wanted.has(file)) continue;
    if (file === LOCAL && result.failed.includes(IGNORE)) { result.failed.push(file); continue; }
    try { await createFile(plan.folder, file, text); result.created.push(file); } catch { result.failed.push(file); }
  }
  return result;
}
