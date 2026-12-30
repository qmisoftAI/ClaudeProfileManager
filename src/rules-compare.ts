import { randomUUID } from 'node:crypto';
import { lstat, mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { inspectPath } from './diagnostics';
import { EXISTING_LOGIN, LaunchError, usableFolder } from './launcher';
import { compareRules, markWords, mergeSide, type Choice, type Diff, type MergedSide, type Segment } from './rules-diff';
import { hash, hiddenNote, importNote, listRules, readText, replaceText, RULE_FILE, sourceFolder, visible, type SyncNotice, type UndoResult } from './rules-sync';

// Compares a rule file of the normal .claude folder ("left") with one of a project ("right") and merges them.
// This is the only code that writes to the normal .claude folder: one named rule file, after the user has seen and confirmed the exact text.
type Side = 'left' | 'right';
type Env = Record<string, string | undefined>;
export interface FileOption { file: string; exists: boolean }
export interface Project { normal: string; folder: string; git: boolean; left: FileOption[]; right: FileOption[]; notices: SyncNotice[] }
export interface EntryView { id: string; kind: 'same' | 'changed' | Side; left: Segment[]; right: Segment[]; choices: Choice[]; note: string }
export interface Comparison { id: string; project: Project; files: Record<Side, { file: string; text: string | null }>; diff: Diff }
// One exact result. Saving takes this object, so nothing but the text that was shown can be written.
export interface Built { id: string; comparison: Comparison; results: Result[]; views: ResultView[] }
export interface ResultView { side: Side; file: string; isNew: boolean; changed: boolean; pieces: { text: string; own: boolean }[]; warnings: string[]; needsConsent: boolean }
interface MergeRecord { version: 1; at: string; files: { side: Side; folder: string; file: string; before: string | null; after: string }[] }

const PROJECT_FILES = ['CLAUDE.md', 'AGENTS.md', '.claude/CLAUDE.md', 'CLAUDE.local.md'];
const RECORDS = 'merges', KEEP = 20;
const CHANGED = 'One of the files changed since it was compared. Compare them again.';
const inside = (parent: string, child: string): boolean => { const relative = path.relative(parent, child); return !relative || (relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative)); };
const allowed = (side: Side, file: string): boolean => side === 'left' ? RULE_FILE.test(file) : PROJECT_FILES.includes(file) || (file.startsWith('.claude/rules/') && RULE_FILE.test(file.slice('.claude/'.length)));

async function insideGit(folder: string): Promise<boolean> {
  for (let current = folder; ; current = path.dirname(current)) {
    try { await lstat(path.join(current, '.git')); return true; } catch { /* Look further up. */ }
    if (path.dirname(current) === current) return false;
  }
}
export async function openProject(root: string, picked: unknown, env?: Env, home?: string): Promise<Project> {
  const normal = sourceFolder(root, EXISTING_LOGIN, env, home), folder = await usableFolder(picked);
  if (!folder || await inspectPath(folder) !== 'present') throw new LaunchError('That folder cannot be used. Choose a normal project folder on this computer.');
  if (inside(normal, folder) || inside(root, folder) || path.relative(normal, path.join(folder, '.claude')) === '') throw new LaunchError('Choose a project folder, not the folder that holds your normal .claude folder or this app\'s data.');
  if (['link-skipped', 'unavailable'].includes(await inspectPath(normal))) throw new LaunchError('Your normal .claude folder is linked or cannot be read.');
  const own = await listRules(normal), theirs = await listRules(folder, '.claude/rules');
  const exists = async (base: string, file: string) => await inspectPath(path.join(base, ...file.split('/'))) !== 'missing';
  const right: FileOption[] = [];
  for (const file of PROJECT_FILES) { const found = await exists(folder, file); if (found || file === 'CLAUDE.md') right.push({ file, exists: found }); }
  return {
    normal, folder, git: await insideGit(folder),
    left: [{ file: 'CLAUDE.md', exists: await exists(normal, 'CLAUDE.md') }, ...own.files.map(file => ({ file, exists: true }))],
    right: [...right, ...theirs.files.map(file => ({ file, exists: true }))],
    notices: [...own.notices, ...theirs.notices].map(n => ({ file: visible(n.file), message: n.message }))
  };
}
const joined = (blocks: { raw: string }[]): string => blocks.map(block => block.raw).join('').trimEnd();
export async function openComparison(project: Project, left: unknown, right: unknown): Promise<{ comparison: Comparison; entries: EntryView[] }> {
  if (!project.left.some(o => o.file === left) || !project.right.some(o => o.file === right)) throw new LaunchError('Choose one file on each side.');
  const load = async (folder: string, file: string): Promise<string | null> => {
    const read = await readText(folder, file);
    if (read.state === 'refused') throw new LaunchError(`${visible(file)}: ${read.message}`);
    return read.state === 'ok' ? read.text : null;
  };
  const files = { left: { file: left as string, text: await load(project.normal, left as string) }, right: { file: right as string, text: await load(project.folder, right as string) } };
  if (files.left.text === null && files.right.text === null) throw new LaunchError('Neither of these files exists yet, so there is nothing to compare.');
  const diff = compareRules(files.left.text ?? '', files.right.text ?? '');
  if (diff === 'too-large') throw new LaunchError('These files are too large and too different to compare.');
  if (!diff) throw new LaunchError('One of the files has a code block or comment that is never closed. Fix that first, then compare again.');
  const budget = { cells: 4e6 };
  const entries = diff.entries.map((entry): EntryView => {
    const texts = { left: joined(entry.left), right: joined(entry.right) };
    const marked = entry.kind === 'changed' ? markWords(visible(texts.left), visible(texts.right), budget) : { left: texts.left ? [{ text: visible(texts.left), changed: false }] : [], right: texts.right ? [{ text: visible(texts.right), changed: false }] : [] };
    const both = `${texts.left}\n${texts.right}`;
    const note = entry.kind === 'same' ? '' : [hiddenNote(both) && 'Contains hidden characters, shown as \uFFFD.', entry.moved ? 'The other file has the same text in another place.' : '', importNote(both) && 'Refers to other files with @. Such a path may not work in the other file.'].filter(Boolean).join(' ');
    return { id: entry.id, kind: entry.kind, ...marked, choices: entry.choices, note };
  });
  return { comparison: { id: randomUUID(), project, files, diff }, entries };
}
function readChoices(diff: Diff, value: unknown): Record<string, Choice> {
  if (typeof value !== 'object' || value === null) throw new LaunchError('Compare the files again.');
  const byId = new Map(diff.entries.map(entry => [entry.id, entry])), choices: Record<string, Choice> = {};
  for (const [id, choice] of Object.entries(value)) { if (!byId.get(id)?.choices.includes(choice)) throw new LaunchError('Compare the files again.'); choices[id] = choice; }
  return choices;
}
interface Result { side: Side; file: string; before: string | null; merged: MergedSide; changed: boolean; needsConsent: boolean }
// Looks only a short way past each @, so that long text without spaces stays fast.
function hasEmail(text: string): boolean {
  for (let at = text.indexOf('@'); at >= 0; at = text.indexOf('@', at + 1)) if (/[^\s@<>()]/.test(text[at - 1] ?? ' ') && /^[^\s@<>()]+\.[a-z]{2,}/i.test(text.slice(at + 1, at + 256))) return true;
  return false;
}
export function buildResults(comparison: Comparison, value: unknown): Built {
  const choices = readChoices(comparison.diff, value);
  const results = (['left', 'right'] as const).map((side): Result => {
    const merged = mergeSide(comparison.diff, side, choices), { file, text } = comparison.files[side];
    if (!merged) throw new LaunchError('This combination would leave a code block or comment open. Choose differently.');
    if (Buffer.byteLength(merged.text) > 1024 * 1024) throw new LaunchError('The result would be larger than 1 MB.');
    return { side, file, before: text, merged, changed: merged.text !== (text ?? ''), needsConsent: side === 'right' && comparison.project.git && Boolean(merged.foreign.trim()) };
  });
  const views = results.map(({ side, file, before, merged, changed, needsConsent }): ResultView => ({
    side, file: visible(file), isNew: before === null, changed, needsConsent, pieces: merged.pieces.map(piece => ({ text: visible(piece.text), own: piece.own })),
    warnings: [
      merged.removed ? `Removes ${merged.removed} ${merged.removed === 1 ? 'rule' : 'rules'} from this file.` : '',
      needsConsent ? 'This file is in a git project. Personal rules copied into it can be committed and seen by others.' : '',
      side === 'right' && hasEmail(merged.foreign) ? 'The copied text contains an email address.' : '',
      side === 'left' && merged.foreign.trim() ? 'These rules will apply to every project on this computer.' : '',
      merged.shifted ? 'A rule that stays ends up under a different heading. Check the result.' : '',
      hiddenNote(merged.foreign) ? 'The copied text contains hidden characters, shown as \uFFFD.' : ''
    ].filter(Boolean)
  }));
  return { id: randomUUID(), comparison, results, views };
}
const folderOf = (project: Project, side: Side): string => side === 'left' ? project.normal : project.folder;
export async function saveMerge(root: string, built: Built, sides: unknown, consent: unknown): Promise<number> {
  if (!Array.isArray(sides) || !sides.length || sides.some(side => side !== 'left' && side !== 'right')) throw new LaunchError('Tick at least one file to write.');
  const { comparison } = built, { project } = comparison, results = built.results.filter(result => sides.includes(result.side) && result.changed);
  if (!results.length) throw new LaunchError('Nothing would change in the ticked files.');
  if (results.some(result => result.needsConsent) && consent !== true) throw new LaunchError('Confirm the warning about the git project first.');
  // Both files must still be what was compared, also the one that is only read.
  for (const side of ['left', 'right'] as const) {
    const read = await readText(folderOf(project, side), comparison.files[side].file);
    if (read.state === 'refused' || (read.state === 'ok' ? read.text : null) !== comparison.files[side].text) throw new LaunchError(CHANGED);
  }
  const record: MergeRecord = { version: 1, at: new Date().toISOString(), files: results.map(({ side, file, before, merged }) => ({ side, folder: folderOf(project, side), file, before, after: hash(merged.text) })) };
  const saved = await writeRecord(root, record);
  try { for (const { side, file, before, merged } of results) await replaceText(folderOf(project, side), file, before, merged.text); }
  catch (error) {
    if ((await restore(record)).kept) throw new LaunchError('The merge stopped partway. Press Undo last merge to restore the earlier files.');
    await rm(saved, { force: true });
    throw new LaunchError(error instanceof LaunchError ? CHANGED : 'The files could not be written. Both are as they were before.');
  }
  return results.length;
}
// The earlier text of each changed file is kept in the app's data folder, never in the project.
async function recordFiles(root: string): Promise<string[]> {
  const folder = path.join(root, RECORDS); if (await inspectPath(folder) !== 'present') return [];
  return (await readdir(folder)).filter(name => /^\d{13}-[a-f0-9-]{36}\.json$/.test(name)).sort().map(name => path.join(folder, name));
}
async function writeRecord(root: string, record: MergeRecord): Promise<string> {
  const folder = path.join(root, RECORDS); await mkdir(folder, { recursive: true, mode: 0o700 });
  if (await inspectPath(folder) !== 'present') throw new LaunchError('The backup folder is linked or cannot be used. Nothing was changed.');
  const target = path.join(folder, `${Date.now()}-${randomUUID()}.json`);
  await writeFile(`${target}.tmp`, JSON.stringify(record), { flag: 'wx', mode: 0o600 }); await rename(`${target}.tmp`, target);
  for (const old of (await recordFiles(root)).slice(0, -KEEP)) await rm(old, { force: true });
  return target;
}
async function latest(root: string, env?: Env, home?: string): Promise<{ path: string; record: MergeRecord } | null> {
  const file = (await recordFiles(root)).at(-1); if (!file || await inspectPath(file) !== 'present') return null;
  try {
    const record = JSON.parse(await readFile(file, 'utf8')) as MergeRecord, normal = sourceFolder(root, EXISTING_LOGIN, env, home);
    const valid = record.version === 1 && Number.isFinite(Date.parse(record.at)) && record.files.every(f => (f.side === 'left' ? path.relative(normal, f.folder) === '' : f.side === 'right' && path.isAbsolute(f.folder)) && allowed(f.side, f.file) && (f.before === null || typeof f.before === 'string') && typeof f.after === 'string');
    return valid ? { path: file, record } : null;
  } catch { return null; }
}
async function restore(record: MergeRecord): Promise<UndoResult> {
  const result: UndoResult = { restored: 0, kept: 0 };
  for (const { folder, file, before, after } of record.files) {
    try {
      const read = await readText(folder, file), now = read.state === 'ok' ? read.text : null;
      if (read.state !== 'refused' && now === before) continue;
      // Edited after the merge: leave it alone rather than lose that edit.
      if (now === null || hash(now) !== after) { result.kept++; continue; }
      if (before === null) await rm(path.join(folder, ...file.split('/'))); else await replaceText(folder, file, now, before);
      result.restored++;
    } catch { result.kept++; }
  }
  return result;
}
export async function lastMerge(root: string, env?: Env, home?: string): Promise<{ at: string; files: string[] } | null> {
  const found = await latest(root, env, home);
  return found && { at: found.record.at, files: found.record.files.map(f => visible(path.join(f.folder, ...f.file.split('/')))) };
}
export async function undoMerge(root: string, env?: Env, home?: string): Promise<UndoResult> {
  const found = await latest(root, env, home); if (!found) throw new LaunchError('There is no merge to undo.');
  const result = await restore(found.record);
  if (!result.kept) await rm(found.path, { force: true });
  return result;
}
