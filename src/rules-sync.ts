import { createHash, randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { chmod, lstat, mkdir, open, readdir, rename, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { inspectPath } from './diagnostics';
import { EXISTING_LOGIN, LaunchError, loginFolder } from './launcher';
import { addPermissions, LISTS, mergeRules, parseRules, readPermissions, removePermissions, type PermissionRules, type RuleList } from './rules-merge';

// Adds the rules of one account to another. Rule texts are shown in the window and written to the target account only:
// never log or export them, and never store them in the repository.
export const RULE_KINDS = ['instructions', 'rules', 'permissions'] as const;
export type RuleKind = typeof RULE_KINDS[number];
export interface SyncItem { id: string; kind: RuleKind; file: string; action: 'new' | 'add'; text: string; note: string; selected: boolean }
export interface SyncNotice { file: string; message: string }
export interface SyncPreview { id: string; items: SyncItem[]; notices: SyncNotice[]; unchanged: number }
export interface SyncResult { files: number; permissions: number }
export interface UndoResult { restored: number; kept: number }

interface FileChange { file: string; before: string | null; after: string }
export interface SyncPlan { preview: SyncPreview; target: string; files: Map<string, FileChange>; permissions: Map<string, { list: RuleList; rule: string }>; settings: string | null }
interface UndoRecord { version: 1; at: string; files: { file: string; before: string | null; after: string }[]; permissions: PermissionRules }

// The rule file checks below are shared with rules-compare.ts.
const MAX_BYTES = 1024 * 1024, MAX_FILES = 200, MAX_DEPTH = 6;
const INSTRUCTIONS = 'CLAUDE.md', SETTINGS = 'settings.json', UNDO = 'rules-undo.json';
export const RULE_FILE = /^(?:CLAUDE\.md|rules(?:\/(?!\.{1,2}(?:\/|$))[^/\\:*?"<>|\u0000-\u001f]+)+\.md)$/i;
export const hash = (text: string): string => createHash('sha256').update(text).digest('hex');
// Characters nobody can see could hide instructions from the preview. Two that emoji need stay as they are.
const HIDDEN = /(?![\t\n\u200d\ufe0f])[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}]/gu;
const plain = (text: string): string => text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
export const visible = (text: string): string => plain(text).replace(HIDDEN, '\uFFFD');
export const hiddenNote = (text: string): string => plain(text).search(HIDDEN) < 0 ? '' : 'Contains hidden characters, shown as \uFFFD. Check this text before you tick it.';
const emptyRules = (): PermissionRules => ({ allow: [], ask: [], deny: [] });

// The existing login may be read when the user picks it as the source. It is never a target: targetFolder refuses it.
export function sourceFolder(root: string, accountId: unknown, env: Record<string, string | undefined> = process.env, home = os.homedir()): string {
  if (accountId !== EXISTING_LOGIN) return loginFolder(root, accountId);
  const own = env.CLAUDE_CONFIG_DIR;
  return own && path.isAbsolute(own) ? path.resolve(own) : path.join(home, '.claude');
}
const targetFolder = (root: string, accountId: unknown): string => loginFolder(root, accountId);

type Read = { state: 'ok'; text: string } | { state: 'missing' } | { state: 'refused'; message: string };
const refused = (message: string): Read => ({ state: 'refused', message });
export async function readText(folder: string, file: string): Promise<Read> {
  const target = path.join(folder, ...file.split('/'));
  const state = await inspectPath(target);
  if (state === 'missing') return { state };
  if (state !== 'present') return refused(state === 'link-skipped' ? 'This is a link, so it was left out.' : 'This file cannot be read.');
  let handle;
  try {
    const before = await lstat(target, { bigint: true });
    if (!before.isFile()) return refused('This is not a normal file.');
    if (before.size > MAX_BYTES) return refused('This file is larger than 1 MB.');
    handle = await open(target, constants.O_RDONLY | (constants.O_NOFOLLOW || 0));
    const stat = await handle.stat({ bigint: true });
    if (!stat.isFile() || stat.ino !== before.ino || stat.dev !== before.dev) return refused('This file changed while it was read.');
    const bytes = await handle.readFile();
    if (bytes.length > MAX_BYTES) return refused('This file is larger than 1 MB.');
    const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
    return text.includes('\u0000') ? refused('This file is not UTF-8 text.') : { state: 'ok', text };
  } catch (error) { return refused(error instanceof TypeError ? 'This file is not UTF-8 text.' : 'This file cannot be read.'); }
  finally { await handle?.close(); }
}
// `files` are rule files; `occupied` also holds everything that is in the way of a new file, in lower case for Windows.
export async function listRules(folder: string, base = 'rules'): Promise<{ files: string[]; occupied: Map<string, string>; notices: SyncNotice[]; usable: boolean }> {
  const files: string[] = [], occupied = new Map<string, string>(), notices: SyncNotice[] = [];
  const state = await inspectPath(path.join(folder, ...base.split('/')));
  if (state === 'missing') return { files, occupied, notices, usable: true };
  if (state !== 'present') return { files, occupied, notices: [{ file: base, message: state === 'link-skipped' ? 'This folder is a link, so it was left out.' : 'This folder cannot be read.' }], usable: false };
  const walk = async (relative: string, depth: number): Promise<void> => {
    const entries = await readdir(path.join(folder, ...relative.split('/')), { withFileTypes: true });
    for (const entry of entries.sort((a, b) => a.name < b.name ? -1 : 1)) {
      const file = `${relative}/${entry.name}`; occupied.set(file.toLowerCase(), file);
      if (entry.isSymbolicLink()) notices.push({ file, message: 'This is a link, so it was left out.' });
      else if (entry.isDirectory()) { if (depth >= MAX_DEPTH) throw new LaunchError('The rules folder has too many levels.'); await walk(file, depth + 1); }
      else if (entry.isFile() && /\.md$/i.test(entry.name)) {
        if (files.length >= MAX_FILES) throw new LaunchError(`The rules folder has more than ${MAX_FILES} files.`);
        if (RULE_FILE.test(`rules${file.slice(base.length)}`)) files.push(file); else notices.push({ file, message: 'This file name cannot be used on every system.' });
      }
    }
  };
  try { await walk(base, 1); } catch (error) { if (error instanceof LaunchError) throw error; throw new LaunchError('A rules folder could not be read. Nothing was changed.'); }
  return { files, occupied, notices, usable: true };
}
export function importNote(text: string): string {
  let fence = '';
  for (const line of text.split('\n')) {
    const mark = /^[ \t]*(`{3,}|~{3,})/.exec(line)?.[1];
    if (mark && (!fence || mark.startsWith(fence))) { fence = fence ? '' : mark; continue; }
    if (!fence && /(?:^|\s)@[^\s@]*[\\/.][^\s@]/.test(line.replace(/`[^`]*`/g, ''))) return 'Refers to other files with @. Those files are not copied.';
  }
  return '';
}
// Every allow rule starts unticked: many programs can run any command, so no list of risky ones would be complete.
function permissionEntry(list: RuleList, rule: string, target: PermissionRules): { note: string; selected: boolean } {
  const { note, selected } = permissionNote(list, rule, target), hidden = hiddenNote(rule);
  return { note: [hidden, note].filter(Boolean).join(' '), selected: selected && list !== 'allow' && !hidden };
}
function permissionNote(list: RuleList, rule: string, target: PermissionRules): { note: string; selected: boolean } {
  if (/^\w+\(\/(?!\/)/.test(rule)) return { note: 'This path belongs to the source account\'s own folder, so it may not fit here.', selected: false };
  if (list === 'allow' && /^(?:Bash|PowerShell)(?:\([\s:*]*\))?$|^\*$/.test(rule)) return { note: 'Lets Claude run any command without asking.', selected: false };
  if (list !== 'deny' && target.deny.includes(rule)) return { note: 'The target account denies this. Deny still wins.', selected: true };
  if (list === 'allow' && target.ask.includes(rule)) return { note: 'The target account asks for this. Ask still wins.', selected: true };
  if (list === 'deny' && (target.allow.includes(rule) || target.ask.includes(rule))) return { note: 'The target account permits this now. It will be blocked.', selected: true };
  return { note: '', selected: true };
}

export async function planSync(root: string, sourceId: unknown, targetId: unknown, kinds: unknown, env?: Record<string, string | undefined>, home?: string): Promise<SyncPlan> {
  const source = sourceFolder(root, sourceId, env, home), target = targetFolder(root, targetId);
  if (path.relative(source, target) === '') throw new LaunchError('Choose two different accounts.');
  if (!Array.isArray(kinds) || !kinds.length || kinds.some(kind => !RULE_KINDS.includes(kind))) throw new LaunchError('Choose at least one type of rule.');
  const plan: SyncPlan = { preview: { id: randomUUID(), items: [], notices: [], unchanged: 0 }, target, files: new Map(), permissions: new Map(), settings: null };
  const { preview } = plan;
  const notice = (side: 'Source' | 'Target', file: string, message: string) => { preview.notices.push({ file: `${side}: ${visible(file)}`, message }); };
  const addFile = (kind: RuleKind, change: FileChange, text: string, note: string) => {
    const id = String(plan.files.size + plan.permissions.size); plan.files.set(id, change);
    preview.items.push({ id, kind, file: visible(change.file), action: change.before === null ? 'new' : 'add', text: visible(text), note: [hiddenNote(text), note, importNote(text)].filter(Boolean).join(' '), selected: !hiddenNote(text) });
  };
  if (['link-skipped', 'unavailable'].includes(await inspectPath(source))) throw new LaunchError('The source account folder is linked or cannot be read. Nothing was changed.');
  if (['link-skipped', 'unavailable'].includes(await inspectPath(target))) throw new LaunchError('The target account folder is linked or cannot be read. Nothing was changed.');
  const own = await listRules(target), taken = new Set<string>();
  // Adds a file under its own name, inside the file of that name, or beside it when the two cannot be combined.
  const place = async (kind: RuleKind, name: string, text: string, note = ''): Promise<void> => {
    if (!own.usable) { notice('Target', 'rules', 'This folder is a link or cannot be read, so nothing is added to it.'); return; }
    for (let n = 1; n <= 20; n++) {
      const wanted = n === 1 ? name : name.replace(/\.md$/i, `-${n}.md`);
      if (taken.has(wanted.toLowerCase())) continue;
      const existing = own.occupied.get(wanted.toLowerCase());
      const beside = n > 1 ? 'Saved beside the target\'s own file of the same name, because the two cannot be combined.' : '';
      if (!existing) { taken.add(wanted.toLowerCase()); addFile(kind, { file: wanted, before: null, after: text }, text, note || beside); return; }
      const current = await readText(target, existing);
      if (current.state !== 'ok') continue;
      if (current.text === text) { preview.unchanged++; return; }
      // Different front matter means a different scope, so those rules must not be mixed.
      const merged = parseRules(current.text).frontmatter === parseRules(text).frontmatter ? mergeRules(text, current.text) : null;
      if (!merged) continue;
      if (!merged.added) { preview.unchanged++; return; }
      taken.add(wanted.toLowerCase()); addFile(kind, { file: existing, before: current.text, after: merged.text }, merged.added, note); return;
    }
    notice('Source', name, 'No free file name was found in the target account.');
  };
  if (kinds.includes('instructions')) {
    const from = await readText(source, INSTRUCTIONS), to = await readText(target, INSTRUCTIONS);
    if (from.state === 'refused') notice('Source', INSTRUCTIONS, from.message);
    else if (to.state === 'refused') notice('Target', INSTRUCTIONS, to.message);
    else if (from.state === 'missing' || !from.text.trim()) notice('Source', INSTRUCTIONS, 'This account has none.');
    else if (to.state === 'missing') addFile('instructions', { file: INSTRUCTIONS, before: null, after: from.text }, from.text, '');
    else {
      const merged = mergeRules(from.text, to.text);
      if (!merged) await place('instructions', 'rules/from-claude-md.md', from.text, 'Added as a separate rules file, because it cannot be combined safely with the target\'s CLAUDE.md.');
      else if (!merged.added) preview.unchanged++;
      else addFile('instructions', { file: INSTRUCTIONS, before: to.text, after: merged.text }, merged.added, '');
    }
  }
  if (kinds.includes('rules')) {
    const from = await listRules(source);
    for (const entry of from.notices) notice('Source', entry.file, entry.message);
    if (!from.files.length && from.usable) notice('Source', 'rules', 'This account has no rule files.');
    for (const file of from.files) {
      const content = await readText(source, file);
      if (content.state === 'ok') await place('rules', file, content.text);
      else notice('Source', file, content.state === 'refused' ? content.message : 'This file was removed while it was read.');
    }
  }
  if (kinds.includes('permissions')) {
    const from = await readText(source, SETTINGS), to = await readText(target, SETTINGS);
    const wanted = from.state === 'ok' ? readPermissions(from.text) : from.state === 'missing' ? emptyRules() : null;
    const present = to.state === 'ok' ? readPermissions(to.text) : to.state === 'missing' ? emptyRules() : null;
    if (!wanted) notice('Source', SETTINGS, from.state === 'refused' ? from.message : 'Its permission rules cannot be read.');
    else if (!present) notice('Target', SETTINGS, to.state === 'refused' ? to.message : 'Its permission rules cannot be read, so nothing is added.');
    else {
      plan.settings = to.state === 'ok' ? to.text : null;
      if (!LISTS.some(list => wanted[list].length)) notice('Source', SETTINGS, 'This account has no permission rules.');
      for (const list of LISTS) for (const rule of wanted[list]) {
        if (present[list].includes(rule)) { preview.unchanged++; continue; }
        const id = String(plan.files.size + plan.permissions.size); plan.permissions.set(id, { list, rule });
        preview.items.push({ id, kind: 'permissions', file: list, action: 'add', text: visible(rule), ...permissionEntry(list, rule, present) });
      }
    }
  }
  return plan;
}

const CHANGED = 'The target account\'s rules changed since the preview. Press Preview again.';
async function currentText(folder: string, file: string): Promise<string | null> {
  const read = await readText(folder, file);
  if (read.state === 'refused') throw new LaunchError(CHANGED);
  return read.state === 'ok' ? read.text : null;
}
// Writes beside the file and swaps it in, so a crash never leaves half a file. Refuses if the file is not as expected.
export async function replaceText(folder: string, file: string, expected: string | null, text: string): Promise<void> {
  const target = path.join(folder, ...file.split('/')), parent = path.dirname(target);
  await mkdir(parent, { recursive: true, mode: 0o700 });
  if (await inspectPath(parent) !== 'present') throw new LaunchError(CHANGED);
  if (expected === null) {
    if (await currentText(folder, file) !== null) throw new LaunchError(CHANGED);
    await writeFile(target, text, { flag: 'wx', mode: 0o600 }); return;
  }
  const temporary = path.join(parent, `.cpm-${randomUUID()}.tmp`);
  try {
    await writeFile(temporary, text, { flag: 'wx', mode: 0o600 });
    await chmod(temporary, (await lstat(target)).mode & 0o777);
    if (await currentText(folder, file) !== expected) throw new LaunchError(CHANGED);
    await rename(temporary, target);
  } finally { await rm(temporary, { force: true }); }
}
const undoFolder = (target: string): string => path.dirname(target);

export async function applySync(plan: SyncPlan, ids: unknown): Promise<SyncResult> {
  if (!Array.isArray(ids) || ids.some(id => !plan.files.has(id) && !plan.permissions.has(id))) throw new LaunchError('Press Preview again.');
  const chosen = new Set(ids as string[]), { target } = plan;
  const files = [...plan.files].filter(([id]) => chosen.has(id)).map(([, change]) => change);
  const permissions = emptyRules(); let count = 0;
  for (const [id, { list, rule }] of plan.permissions) if (chosen.has(id)) { permissions[list].push(rule); count++; }
  if (!files.length && !count) throw new LaunchError('Nothing is ticked.');
  for (const change of files) if (await currentText(target, change.file) !== change.before) throw new LaunchError(CHANGED);
  const settings = count ? addPermissions(plan.settings ?? '{}', permissions) : null;
  if (count && (settings === null || await currentText(target, SETTINGS) !== plan.settings)) throw new LaunchError(CHANGED);
  // The undo record comes first, so that an interrupted sync can be undone too. It holds no settings, only the added rules.
  await mkdir(target, { recursive: true, mode: 0o700 });
  if (await inspectPath(target) !== 'present') throw new LaunchError(CHANGED);
  const record: UndoRecord = { version: 1, at: new Date().toISOString(), files: files.map(({ file, before, after }) => ({ file, before, after: hash(after) })), permissions };
  await writeUndo(target, record);
  try {
    for (const change of files) await replaceText(target, change.file, change.before, change.after);
    if (settings !== null) await replaceText(target, SETTINGS, plan.settings, settings);
  } catch (error) {
    let complete = false;
    try { complete = (await undo(target)).kept === 0; } catch { /* Reported below. */ }
    if (!complete) throw new LaunchError('The sync stopped partway and could not be undone completely. Press Undo last sync to try again.');
    throw error instanceof LaunchError ? error : new LaunchError('The rules could not be written. The target account is as it was before.');
  }
  return { files: files.length, permissions: count };
}

async function writeUndo(target: string, record: UndoRecord): Promise<void> {
  const file = path.join(undoFolder(target), UNDO), temporary = `${file}.${randomUUID()}.tmp`;
  try { await writeFile(temporary, JSON.stringify(record), { flag: 'wx', mode: 0o600 }); await rename(temporary, file); }
  finally { await rm(temporary, { force: true }); }
}
async function readUndo(target: string): Promise<UndoRecord | null> {
  const read = await readUndoText(target); if (read === null) return null;
  try {
    const data = JSON.parse(read) as UndoRecord;
    const valid = data.version === 1 && Number.isFinite(Date.parse(data.at)) && Array.isArray(data.files) &&
      data.files.every(f => RULE_FILE.test(f.file) && (f.before === null || typeof f.before === 'string') && typeof f.after === 'string') &&
      LISTS.every(list => Array.isArray(data.permissions[list]) && data.permissions[list].every(rule => typeof rule === 'string'));
    return valid ? data : null;
  } catch { return null; }
}
// The record can hold several rule files, so the size limit for a single file does not apply.
async function readUndoText(target: string): Promise<string | null> {
  const file = path.join(undoFolder(target), UNDO);
  if (await inspectPath(file) !== 'present') return null;
  const handle = await open(file, constants.O_RDONLY | (constants.O_NOFOLLOW || 0));
  try { return (await handle.stat()).isFile() ? await handle.readFile('utf8') : null; } finally { await handle.close(); }
}
async function undo(target: string): Promise<UndoResult> {
  const record = await readUndo(target); if (!record) throw new LaunchError('There is no sync to undo for this account.');
  const result: UndoResult = { restored: 0, kept: 0 };
  for (const { file, before, after } of record.files) {
    try {
      const now = await currentText(target, file);
      if (now === before) continue;
      // Edited after the sync: leave it alone rather than lose that edit.
      if (now === null || hash(now) !== after) { result.kept++; continue; }
      if (before === null) await rm(path.join(target, ...file.split('/'))); else await replaceText(target, file, now, before);
      result.restored++;
    } catch { result.kept++; }
  }
  if (LISTS.some(list => record.permissions[list].length)) {
    try {
      const now = await currentText(target, SETTINGS), next = now === null ? null : removePermissions(now, record.permissions);
      const rules = now === null ? emptyRules() : readPermissions(now);
      if (now !== null && next === null) result.kept++;
      else if (now !== null && rules && LISTS.some(list => record.permissions[list].some(rule => rules[list].includes(rule)))) { await replaceText(target, SETTINGS, now, next!); result.restored++; }
    } catch { result.kept++; }
  }
  if (!result.kept) await rm(path.join(undoFolder(target), UNDO), { force: true });
  return result;
}
export async function undoSync(root: string, targetId: unknown): Promise<UndoResult> { return undo(targetFolder(root, targetId)); }
export async function lastSync(root: string, targetId: unknown): Promise<string | null> { return (await readUndo(targetFolder(root, targetId)))?.at ?? null; }
