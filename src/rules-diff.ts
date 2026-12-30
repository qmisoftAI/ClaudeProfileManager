import { parseRules } from './rules-merge';

// Compares two rule files rule by rule and builds the merged text. Works on text only, without file access.
export type Choice = 'leave' | 'left' | 'right' | 'both';
type Side = 'left' | 'right';
interface Block { kind: 'front' | 'heading' | 'item' | 'text'; raw: string; level: number; key: string }
export interface DiffEntry { id: string; kind: 'same' | 'changed' | Side; left: Block[]; right: Block[]; choices: Choice[]; moved: boolean }
export interface Diff { entries: DiffEntry[]; left: Block[]; right: Block[]; bom: Record<Side, boolean>; eol: Record<Side, string> }
export interface MergedSide { text: string; pieces: { text: string; own: boolean }[]; foreign: string; shifted: boolean; removed: number }
export interface Segment { text: string; changed: boolean }

const squash = (text: string): string => text.trim().replace(/\s+/g, ' ');
// The blocks put together are exactly the file again, including blank lines.
function split(source: string): Block[] | null {
  const parsed = parseRules(source); if (parsed.open) return null;
  const starts = [...parsed.headings.map(h => ({ start: h.start, kind: 'heading' as const, level: h.level })), ...parsed.units.map(u => ({ start: u.start, kind: u.item ? 'item' as const : 'text' as const, level: 0 }))].sort((a, b) => a.start - b.start);
  const first = source.startsWith('\uFEFF') ? 1 : 0, blocks: Block[] = [];
  const add = (kind: Block['kind'], raw: string, level: number) => blocks.push({ kind, raw, level, key: `${kind} ${level} ${squash(kind === 'item' ? raw.trimStart().slice(1) : raw)}` });
  if (parsed.frontmatter) add('front', source.slice(first, starts[0]?.start), 0);
  starts.forEach((block, i) => add(block.kind, source.slice(i || parsed.frontmatter ? block.start : first, starts[i + 1]?.start), block.level));
  return blocks;
}
// Longest common sequence with weights; pairs with weight 0 never match. Null when the comparison would be too large.
function align(rows: number, columns: number, weight: (i: number, j: number) => number, limit: number): [number, number][] | null {
  if (rows * columns > limit) return null;
  const width = columns + 1, best = new Float32Array((rows + 1) * width), score = new Float32Array(rows * columns);
  for (let i = rows - 1; i >= 0; i--) for (let j = columns - 1; j >= 0; j--) {
    const w = score[i * columns + j] = weight(i, j);
    best[i * width + j] = Math.max(best[(i + 1) * width + j], best[i * width + j + 1], w ? w + best[(i + 1) * width + j + 1] : 0);
  }
  const pairs: [number, number][] = [];
  for (let i = 0, j = 0; i < rows && j < columns;) {
    const w = score[i * columns + j], here = best[i * width + j];
    if (w && here === Math.fround(w + best[(i + 1) * width + j + 1])) pairs.push([i++, j++]);
    else if (here === best[(i + 1) * width + j]) i++; else j++;
  }
  return pairs;
}
const words = (block: Block): Set<string> => new Set(block.raw.toLowerCase().match(/[\p{L}\p{N}_]+/gu) || []);
function similarity(a: Set<string>, b: Set<string>): number {
  let shared = 0; for (const word of a) if (b.has(word)) shared++;
  const value = a.size + b.size ? 2 * shared / (a.size + b.size) : 0;
  return value >= 0.5 ? value : 0;
}
export function compareRules(left: string, right: string): Diff | null | 'too-large' {
  const L = split(left), R = split(right); if (!L || !R) return null;
  let head = 0, tail = 0;
  while (head < L.length && head < R.length && L[head].key === R[head].key) head++;
  while (tail < L.length - head && tail < R.length - head && L[L.length - 1 - tail].key === R[R.length - 1 - tail].key) tail++;
  const middle = align(L.length - head - tail, R.length - head - tail, (i, j) => L[head + i].key === R[head + j].key ? 1 : 0, 4e6);
  if (!middle) return 'too-large';
  const pairs: [number, number][] = [...Array.from({ length: head }, (_, i): [number, number] => [i, i]), ...middle.map(([i, j]): [number, number] => [head + i, head + j]), ...Array.from({ length: tail }, (_, i): [number, number] => [L.length - tail + i, R.length - tail + i])];
  const entries: DiffEntry[] = [], keys = { left: new Set(L.map(b => b.key)), right: new Set(R.map(b => b.key)) };
  const push = (kind: DiffEntry['kind'], a: Block[], b: Block[]) => {
    const fixed = [...a, ...b].some(block => block.kind === 'front') || (kind === 'changed' && a[0].kind === 'heading');
    entries.push({ id: String(entries.length), kind, left: a, right: b, choices: kind === 'same' ? [] : kind === 'changed' && !fixed ? ['leave', 'left', 'right', 'both'] : ['leave', 'left', 'right'],
      moved: (kind === 'left' && a.some(block => block.kind !== 'heading' && keys.right.has(block.key))) || (kind === 'right' && b.some(block => block.kind !== 'heading' && keys.left.has(block.key))) });
  };
  // A section that only one file has is one difference; loose rules are one difference each.
  const group = (blocks: Block[]): Block[][] => blocks.reduce<Block[][]>((all, block) => { const last = all.at(-1); if (block.kind !== 'heading' && last?.[0].kind === 'heading') last.push(block); else all.push([block]); return all; }, []);
  // Loose rules come before sections and narrower sections before broader ones, so that copying one does not capture the next.
  const rank = (blocks: Block[]): number => blocks[0].kind === 'front' ? 9 : blocks[0].kind === 'heading' ? blocks[0].level : 8;
  const loose = (a: Block[], b: Block[]) => {
    const x = group(a), y = group(b); let i = 0, j = 0;
    while (i < x.length || j < y.length) if (j >= y.length || (i < x.length && rank(x[i]) >= rank(y[j]))) push('left', x[i++], []); else push('right', [], y[j++]);
  };
  const gap = (a: Block[], b: Block[]) => {
    const aw = a.map(words), bw = b.map(words); let i = 0, j = 0;
    for (const [m, n] of align(a.length, b.length, (p, q) => a[p].kind !== b[q].kind || a[p].level !== b[q].level ? 0 : a[p].kind === 'front' ? 2 : similarity(aw[p], bw[q]), 250000) || []) {
      loose(a.slice(i, m), b.slice(j, n)); push('changed', [a[m]], [b[n]]); i = m + 1; j = n + 1;
    }
    loose(a.slice(i), b.slice(j));
  };
  let i = 0, j = 0;
  for (const [m, n] of pairs) { gap(L.slice(i, m), R.slice(j, n)); push('same', [L[m]], [R[n]]); i = m + 1; j = n + 1; }
  gap(L.slice(i), R.slice(j));
  const eol = (text: string) => text.includes('\r\n') ? '\r\n' : '\n';
  return { entries, left: L, right: R, bom: { left: left.startsWith('\uFEFF'), right: right.startsWith('\uFEFF') }, eol: { left: eol(left || right), right: eol(right || left) } };
}
type Chain = { block: Block; level: number }[];
const under = (chain: Chain, block: Block): Chain => block.kind === 'heading' ? [...chain.filter(h => h.level < block.level), { block, level: block.level }] : chain;
// Builds the new text of one file. Rules left alone keep their text.
export function mergeSide(diff: Diff, side: Side, choices: Record<string, Choice>): MergedSide | null {
  const eol = diff.eol[side], other: Side = side === 'left' ? 'right' : 'left';
  // `own` is this file's block, also when its text was replaced; `text` is what is written for it.
  const items: { own: Block | null; shape: Block; text: string; foreign: boolean }[] = []; const foreign: string[] = [];
  const convert = (text: string) => text.replace(/\r\n/g, '\n').replace(/\n/g, eol);
  for (const entry of diff.entries) {
    const wanted = choices[entry.id] ?? 'leave', mine = entry[side], theirs = entry[other];
    const choice = entry.kind === 'same' || wanted === 'leave' ? side : wanted;
    const keep = () => { for (const block of mine) items.push({ own: block, shape: block, text: block.raw, foreign: false }); };
    const copy = () => { for (const block of theirs) { items.push({ own: null, shape: block, text: convert(block.raw), foreign: true }); foreign.push(block.raw); } };
    if (choice === side) keep();
    else if (choice === 'both') { if (side === 'left') { keep(); copy(); } else { copy(); keep(); } }
    else if (entry.kind === 'changed') { items.push({ own: mine[0], shape: theirs[0], text: convert(theirs[0].raw.trimEnd()) + mine[0].raw.slice(mine[0].raw.trimEnd().length), foreign: true }); foreign.push(theirs[0].raw); }
    else copy();
  }
  const original = diff[side], position = new Map(original.map((block, index) => [block, index]));
  let text = '';
  const pieces: MergedSide['pieces'] = [];
  items.forEach((item, index) => {
    const previous = items[index - 1];
    const neighbours = previous?.own && item.own && position.get(item.own) === position.get(previous.own)! + 1;
    if (previous && !neighbours) {
      // A bullet joins the list it follows; the blank line after that list then comes after the new bullet.
      if (item.foreign && previous.shape.kind === 'item' && item.shape.kind === 'item') {
        const spare = /\n([ \t]*\r?\n)+$/.exec(text.slice(-200)); const piece = pieces[pieces.length - 1];
        if (spare && piece.text.endsWith(spare[0])) { const cut = spare[0].length - 1; text = text.slice(0, -cut); piece.text = piece.text.slice(0, -cut); }
      }
      let gap = text.endsWith('\n') ? '' : eol;
      if (!(previous.shape.kind === 'item' && item.shape.kind === 'item') && !/\n[ \t]*\r?\n$/.test(text.slice(-200) + gap)) gap += eol;
      text += gap; pieces[pieces.length - 1].text += gap;
    }
    text += item.text; pieces.push({ text: item.text, own: !item.foreign });
  });
  // A copied last rule ends the file with one line break, whatever followed it in the other file.
  const last = items.at(-1);
  if (last && !last.own) { const piece = pieces[pieces.length - 1], trimmed = piece.text.trimEnd() + eol; text = text.slice(0, text.length - piece.text.length) + trimmed; piece.text = trimmed; }
  if (parseRules(text).open) return null;
  let before: Chain = [], after: Chain = []; const home = new Map<Block, Chain>(); let shifted = false;
  for (const block of original) { before = under(before, block); home.set(block, before); }
  for (const { own, shape } of items) {
    if (shape.kind === 'heading') after = [...after.filter(h => h.level < shape.level), { block: own ?? shape, level: shape.level }];
    if (own && own.kind !== 'heading') { const was = home.get(own)!; if (was.length !== after.length || was.some((h, k) => h.block !== after[k].block)) shifted = true; }
  }
  const kept = new Set(items.map(item => item.own)), removed = original.filter(block => !kept.has(block) && block.kind !== 'heading').length;
  return { text: (diff.bom[side] ? '\uFEFF' : '') + text, pieces, foreign: foreign.join('\n'), shifted, removed };
}
// Marks the words that differ between two versions of a rule.
// The budget is shared by all rules of one comparison; once it is used up, a rule is marked as changed as a whole.
export function markWords(a: string, b: string, budget = { cells: 4e6 }): { left: Segment[]; right: Segment[] } {
  const x = a.match(/\s+|[^\s]+/g) || [], y = b.match(/\s+|[^\s]+/g) || [];
  const pairs = align(x.length, y.length, (i, j) => x[i] === y[j] ? 1 : 0, Math.min(1e6, budget.cells)) || [];
  if (pairs.length || x.length * y.length <= budget.cells) budget.cells -= Math.min(x.length * y.length, 1e6);
  const mark = (tokens: string[], same: Set<number>) => tokens.reduce<Segment[]>((all, text, index) => { const changed = !same.has(index), last = all.at(-1); if (last && last.changed === changed) last.text += text; else all.push({ text, changed }); return all; }, []);
  return { left: mark(x, new Set(pairs.map(p => p[0]))), right: mark(y, new Set(pairs.map(p => p[1]))) };
}
