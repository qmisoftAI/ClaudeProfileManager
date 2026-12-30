import { isDeepStrictEqual } from 'node:util';

// Pure merging. Every function here only adds: existing text and existing settings values are never changed or removed.
interface Heading { level: number; text: string; line: string; start: number }
interface Unit { chain: Heading[]; intro: string | null; text: string; item: boolean; start: number }
interface Parsed { frontmatter: string; units: Unit[]; headings: Heading[]; open: boolean }
export interface Merge { text: string; added: string }

const ITEM = /^ {0,3}[-*+][ \t]+\S/;
const NUMBERED = /^ {0,3}\d{1,9}[.)][ \t]/;
const RULER = /^ {0,3}([-*])(?:[ \t]*\1){2,}[ \t]*$/;
const squash = (text: string): string => text.trim().replace(/\s+/g, ' ');
const headingKey = (heading: Heading): string => `${heading.level} ${squash(heading.text)}`;
const unitKey = (unit: Unit): string => JSON.stringify([unit.chain.map(headingKey), unit.intro && squash(unit.intro), squash(unit.item ? unit.text.trimStart().slice(1) : unit.text)]);

// A unit is one bullet with its nested lines, or one paragraph, code block, comment or numbered list. It is compared
// together with its headings and the "…:" line that introduces it, because the same words can mean something else elsewhere.
export function parseRules(source: string): Parsed {
  let offset = source.startsWith('\uFEFF') ? 1 : 0;
  const matter = /^---[ \t]*\r?\n(?:[^]*?\r?\n)?---[ \t]*(?:\r?\n|$)/.exec(source.slice(offset));
  const frontmatter = matter ? matter[0].replace(/\r\n/g, '\n').trim() : '';
  offset += matter ? matter[0].length : 0;
  const units: Unit[] = [], headings: Heading[] = [];
  let chain: Heading[] = [], intro: string | null = null, fence = '', comment = false, blank = false;
  // The unit being read. No lines means none.
  let lines: string[] = [], item = false, indent = 0, begin = 0;
  const addHeading = (level: number, text: string, line: string, start: number) => {
    const next = { level, text, line, start };
    chain = [...chain.filter(h => h.level < level), next]; headings.push(next); intro = null;
  };
  const close = () => {
    if (!lines.length) return;
    const text = lines.join('\n').trimEnd();
    units.push({ chain, intro: item ? intro : null, text, item, start: begin });
    if (!item) intro = !text.includes('\n') && text.endsWith(':') ? text : null;
    lines = [];
  };
  for (const raw of source.slice(offset).match(/[^\n]*\n|[^\n]+$/g) || []) {
    const start = offset; offset += raw.length;
    const line = raw.replace(/\r?\n$/, '');
    if (comment) { lines.push(line); comment = !line.includes('-->'); continue; }
    if (fence) { lines.push(line); if (new RegExp(`^\\s*${fence[0]}{${fence.length},}\\s*$`).test(line)) fence = ''; continue; }
    if (!line.trim()) { blank = true; if (lines.length) lines.push(''); continue; }
    const depth = /^[ \t]*/.exec(line)![0].replace(/\t/g, '    ').length;
    const numbered = lines.length > 0 && NUMBERED.test(lines[0]);
    // After a blank line only nested content, or the next step of a numbered list, still belongs to the same unit.
    if (blank && lines.length && !(item && depth > indent) && !(numbered && (depth > 1 || NUMBERED.test(line)))) close();
    const wasBlank = blank; blank = false;
    const atx = /^ {0,3}(#{1,6})(?=[ \t]|$)/.exec(line);
    if (atx && !(item && lines.length && depth > indent)) { close(); addHeading(atx[1].length, line.trim().slice(atx[1].length), line.trim(), start); continue; }
    const underline = /^ {0,3}(=+|-{2,})[ \t]*$/.exec(line);
    if (underline && !wasBlank && !item && lines.length === 1) {
      const title = lines[0].trim(), level = underline[1][0] === '=' ? 1 : 2; lines = [];
      addHeading(level, title, `${'#'.repeat(level)} ${title}`, begin); continue;
    }
    const bullet: boolean = ITEM.test(line) && !RULER.test(line) && !(item && lines.length && depth > indent);
    if (bullet) close();
    if (!lines.length) { item = bullet; indent = depth; begin = start; }
    lines.push(line);
    const opened = /^\s*(?:[-*+][ \t]+)?(`{3,}|~{3,})/.exec(line);
    if (opened) fence = opened[1];
    else if (line.lastIndexOf('<!--') > line.lastIndexOf('-->')) comment = true;
  }
  close();
  return { frontmatter, units, headings, open: Boolean(fence) || comment };
}

// Returns null when the addition cannot be placed without risking the meaning of existing text.
export function mergeRules(source: string, target: string): Merge | null {
  const from = parseRules(source), to = parseRules(target);
  if (from.open || to.open) return null;
  const present = new Set(to.units.map(unitKey));
  const missing = from.units.filter(unit => { const key = unitKey(unit); return !present.has(key) && Boolean(present.add(key)); });
  if (!missing.length) return { text: target, added: '' };
  // Text placed before the first broader heading starts and ends its own section, so no existing line changes section.
  const groups = new Map<number, Unit[]>();
  for (const unit of missing) {
    const level = unit.chain[0]?.level ?? 7;
    const position = to.headings.find(h => h.level < level)?.start ?? target.length;
    const group = groups.get(position); if (group) group.push(unit); else groups.set(position, [unit]);
  }
  const eol = target.includes('\r\n') ? '\r\n' : '\n';
  let text = target; const additions: string[] = [];
  for (const [position, units] of [...groups].sort((a, b) => b[0] - a[0])) {
    // Within one place, plain text goes first and narrower sections before broader ones, for the same reason.
    const ordered = units.map((unit, index) => ({ unit, index, level: unit.chain[0]?.level ?? 7 })).sort((a, b) => b.level - a.level || a.index - b.index);
    let out = '', shown: Heading[] = [], intro: string | null = null, item = false;
    const put = (block: string, tight = false) => { out += (out ? (tight ? '\n' : '\n\n') : '') + block; };
    for (const { unit } of ordered) {
      const same = unit.chain.length === shown.length && unit.chain.every((h, i) => h === shown[i]);
      if (!same) {
        const common = unit.chain.findIndex((h, i) => h !== shown[i]);
        // Going back up to a parent section needs its heading again.
        for (const h of unit.chain.slice(common < 0 ? unit.chain.length - 1 : common)) put(h.line);
        shown = unit.chain; intro = null; item = false;
      }
      if (unit.item && unit.intro !== null && unit.intro !== intro) { put(unit.intro); item = false; }
      put(unit.text, unit.item && item);
      item = unit.item; intro = unit.item ? unit.intro : unit.text;
    }
    additions.unshift(out);
    const before = text.slice(0, position), after = text.slice(position);
    const gap = !before.trim() ? '' : /\n[ \t]*\r?\n$/.test(before) ? '' : before.endsWith('\n') ? eol : eol + eol;
    text = before + gap + out.replace(/\n/g, eol) + eol + (after ? eol : '') + after;
  }
  // Prove the result instead of trusting the placement: all old rules in order, all new ones, nothing else.
  const result = parseRules(text), after = result.units.map(unitKey), old = to.units.map(unitKey);
  let cursor = 0; for (const key of after) if (key === old[cursor]) cursor++;
  const found = new Set(after), wanted = new Set([...old, ...from.units.map(unitKey)]);
  if (result.open || result.frontmatter !== to.frontmatter || cursor !== old.length || after.some(key => !wanted.has(key)) || [...wanted].some(key => !found.has(key))) return null;
  return { text, added: additions.join('\n\n') };
}

export const LISTS = ['allow', 'ask', 'deny'] as const;
export type RuleList = typeof LISTS[number];
export type PermissionRules = Record<RuleList, string[]>;
type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value);
function parseSettings(text: string): Json | null {
  try { const data: unknown = JSON.parse(text.replace(/^\uFEFF/, '')); return isObject(data) ? data : null; } catch { return null; }
}
// Only these three lists are taken from a settings file. Everything else in it is dropped here and never returned.
export function readPermissions(text: string): PermissionRules | null {
  const data = parseSettings(text); if (!data) return null;
  if (data.permissions === undefined) return { allow: [], ask: [], deny: [] };
  if (!isObject(data.permissions)) return null;
  const result: PermissionRules = { allow: [], ask: [], deny: [] };
  for (const list of LISTS) {
    const value = data.permissions[list]; if (value === undefined) continue;
    if (!Array.isArray(value) || value.some(rule => typeof rule !== 'string')) return null;
    result[list] = [...new Set(value as string[])];
  }
  return result;
}
function changePermissions(text: string, change: (rules: string[], list: RuleList) => string[]): string | null {
  const data = parseSettings(text), before = parseSettings(text);
  if (!data || !before || !readPermissions(text)) return null;
  const permissions = (data.permissions ?? {}) as Json;
  for (const list of LISTS) {
    const old = (permissions[list] ?? []) as string[]; const next = change(old, list);
    if (next.length !== old.length) permissions[list] = next;
  }
  data.permissions = permissions;
  const { permissions: a, ...rest } = data; const { permissions: b, ...restBefore } = before;
  if (!isDeepStrictEqual(rest, restBefore)) return null;
  const result = JSON.stringify(data, null, 2) + '\n';
  return text.includes('\r\n') ? result.replace(/\n/g, '\r\n') : result;
}
export function addPermissions(text: string, add: PermissionRules): string | null {
  return changePermissions(text, (old, list) => [...old, ...add[list].filter(rule => !old.includes(rule))]);
}
export function removePermissions(text: string, remove: PermissionRules): string | null {
  return changePermissions(text, (old, list) => old.filter(rule => !remove[list].includes(rule)));
}
