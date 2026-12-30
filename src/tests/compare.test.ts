import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { compareRules, markWords, mergeSide, type Choice, type Diff } from '../rules-diff';
import { buildResults, lastMerge, openComparison, openProject, saveMerge, undoMerge } from '../rules-compare';

// Invented rules only.
const diff = (left: string, right: string): Diff => { const result = compareRules(left, right); assert.ok(result && result !== 'too-large'); return result; };
const kinds = (d: Diff) => d.entries.map(e => e.kind);
const every = (d: Diff, choice: Choice) => Object.fromEntries(d.entries.filter(e => e.choices.includes(choice)).map(e => [e.id, choice]));
test('equal, changed and one-sided rules are told apart', () => {
  const d = diff('# Style\n\n- Use two spaces for indentation\n- Be brief\n', '# Style\n\n- Use four spaces for indentation\n- Be brief\n- Write tests\n');
  assert.deepEqual(kinds(d), ['same', 'changed', 'same', 'right']); assert.deepEqual(d.entries[1].choices, ['leave', 'left', 'right', 'both']);
  assert.deepEqual(markWords('Use two spaces', 'Use four spaces').left, [{ text: 'Use ', changed: false }, { text: 'two', changed: true }, { text: ' spaces', changed: false }]);
});
test('left, right, both and leave give the expected text in each file', () => {
  const left = '- Use two spaces for indentation\n- Mine\n', right = '- Use four spaces for indentation\n- Theirs\n', d = diff(left, right);
  assert.deepEqual(kinds(d), ['changed', 'left', 'right']);
  const texts = (choices: Record<string, Choice>) => (['left', 'right'] as const).map(side => mergeSide(d, side, choices)!.text);
  assert.deepEqual(texts({}), [left, right]);
  assert.deepEqual(texts({ 0: 'left' }), [left, '- Use two spaces for indentation\n- Theirs\n']);
  assert.deepEqual(texts({ 0: 'both' }), ['- Use two spaces for indentation\n- Use four spaces for indentation\n- Mine\n', '- Use two spaces for indentation\n- Use four spaces for indentation\n- Theirs\n']);
  assert.deepEqual(texts({ 1: 'left', 2: 'right' }), ['- Use two spaces for indentation\n- Mine\n- Theirs\n', '- Use four spaces for indentation\n- Mine\n- Theirs\n']);
  assert.deepEqual(texts({ 1: 'right', 2: 'left' }), ['- Use two spaces for indentation\n', '- Use four spaces for indentation\n']);
  assert.deepEqual(texts({ 0: 'right', 1: 'left', 2: 'right' })[0], texts({ 0: 'right', 1: 'left', 2: 'right' })[1]);
});
test('a section only one file has is one difference and does not capture other rules', () => {
  const d = diff('# Style\n\n# Git\n\n- Small commits\n- Sign them\n', '# Style\n\n- Use tabs\n');
  assert.deepEqual(kinds(d), ['same', 'right', 'left']);
  const merged = mergeSide(d, 'right', { 2: 'left' })!; assert.equal(merged.text, '# Style\n\n- Use tabs\n\n# Git\n\n- Small commits\n- Sign them\n'); assert.equal(merged.shifted, false);
  assert.equal(mergeSide(diff('# A\n- x one\n', '- x one\n'), 'left', { 0: 'right' })!.shifted, true);
});
test('front matter is replaced as a whole, line endings and byte order mark stay', () => {
  const d = diff('---\npaths: ["a"]\n---\n- One\n', '\uFEFF---\r\npaths: ["b"]\r\n---\r\n- One\r\n');
  assert.deepEqual(d.entries[0].choices, ['leave', 'left', 'right']);
  assert.equal(mergeSide(d, 'right', { 0: 'left' })!.text, '\uFEFF---\r\npaths: ["a"]\r\n---\r\n- One\r\n');
});
test('random files: leaving all changes nothing, and taking one side gives that side\'s rules in both files', () => {
  let seed = 11; const next = (n: number) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
  const parts = ['# A', '# B', '## A', '### C', '- one two three', '- one two four', '  - nested', '- five\n  more', 'Text one two.', 'Text one three.', 'When so:', '1. x\n2. y', '```\n# code\n```', '<!-- note -->', 'Title\n===', '***'];
  const make = () => Array.from({ length: next(12) }, () => parts[next(parts.length)] + (next(2) ? '\n' : '\n\n')).join('');
  const squash = (text: string) => text.split('\n').map(line => line.trim()).filter(Boolean).join('\n');
  for (let i = 0; i < 8000; i++) {
    const left = make(), right = make(), d = diff(left, right), label = JSON.stringify([left, right]);
    assert.deepEqual([mergeSide(d, 'left', {})!.text, mergeSide(d, 'right', {})!.text], [left, right], label);
    for (const side of ['left', 'right'] as const) for (const target of ['left', 'right'] as const) assert.equal(squash(mergeSide(d, target, every(d, side))!.text), squash(d[side].map(b => b.raw).join('')), label);
    // Random choices never drop a rule that was left alone, and never fail to build.
    const choices = Object.fromEntries(d.entries.filter(e => e.choices.length).map(e => [e.id, e.choices[next(e.choices.length)]]));
    const lines = squash(mergeSide(d, 'left', choices)!.text).split('\n');
    let at = 0; for (const entry of d.entries.filter(e => e.kind === 'same' || choices[e.id] === 'leave')) for (const line of squash(entry.left.map(b => b.raw).join('')).split('\n').filter(Boolean)) { at = lines.indexOf(line, at) + 1; assert.ok(at > 0, label); }
  }
});
test('unclosed blocks and huge unrelated files are refused, large similar files are compared quickly', () => {
  assert.equal(compareRules('```\nopen', '- a\n'), null);
  const many = (prefix: string) => Array.from({ length: 20000 }, (_, i) => `- ${prefix} ${i}`).join('\n'); const start = Date.now();
  assert.equal(compareRules(many('a'), many('b')), 'too-large'); const d = diff(many('a'), many('a').replace('a 9000', 'b 9000')); assert.equal(kinds(d).filter(k => k !== 'same').length, 1);
  mergeSide(d, 'left', every(d, 'right')); assert.ok(Date.now() - start < 8000);
});

interface Place { root: string; home: string; normal: string; project: string }
async function places(work: (p: Place) => Promise<void>): Promise<void> {
  // Outside the repository, because the git check looks at every parent folder.
  const base = await mkdtemp(path.join(os.tmpdir(), 'cpm-test-compare-')), p = { root: path.join(base, 'data'), home: path.join(base, 'home'), normal: path.join(base, 'home', '.claude'), project: path.join(base, 'home', 'work', 'demo') };
  try { await mkdir(p.root); await mkdir(p.normal, { recursive: true }); await mkdir(p.project, { recursive: true }); await work(p); } finally { await rm(base, { recursive: true, force: true }); }
}
const put = async (file: string, text: string) => { await mkdir(path.dirname(file), { recursive: true }); await writeFile(file, text); };
const read = (...parts: string[]) => readFile(path.join(...parts), 'utf8');
const open = (p: Place) => openProject(p.root, p.project, {}, p.home);
test('a merge writes only the ticked files, keeps a backup outside the project and can be undone', async () => places(async p => {
  await put(path.join(p.normal, 'CLAUDE.md'), '- Mine\n'); await put(path.join(p.normal, '.credentials.json'), 'private-login'); await put(path.join(p.project, 'CLAUDE.md'), '- Theirs\n');
  const { comparison, entries } = await openComparison(await open(p), 'CLAUDE.md', 'CLAUDE.md');
  assert.deepEqual(entries.map(e => e.kind), ['left', 'right']); const choices = { 0: 'left', 1: 'right' };
  assert.deepEqual(buildResults(comparison, choices).views.map(v => v.pieces.map(x => x.text).join('')), ['- Mine\n- Theirs\n', '- Mine\n- Theirs\n']);
  assert.deepEqual([await read(p.normal, 'CLAUDE.md'), await read(p.project, 'CLAUDE.md')], ['- Mine\n', '- Theirs\n'], 'a result writes nothing');
  assert.equal(await saveMerge(p.root, buildResults(comparison, choices), ['left'], false), 1);
  assert.deepEqual([await read(p.normal, 'CLAUDE.md'), await read(p.project, 'CLAUDE.md')], ['- Mine\n- Theirs\n', '- Theirs\n']);
  assert.deepEqual(await readdir(p.project), ['CLAUDE.md']); assert.equal((await readdir(path.join(p.root, 'merges'))).length, 1);
  assert.deepEqual((await lastMerge(p.root, {}, p.home))?.files, [path.join(p.normal, 'CLAUDE.md')]);
  assert.deepEqual(await undoMerge(p.root, {}, p.home), { restored: 1, kept: 0 });
  assert.equal(await read(p.normal, 'CLAUDE.md'), '- Mine\n'); assert.equal(await read(p.normal, '.credentials.json'), 'private-login'); assert.deepEqual((await readdir(p.normal)).sort(), ['.credentials.json', 'CLAUDE.md']);
  assert.equal(await lastMerge(p.root, {}, p.home), null); await assert.rejects(undoMerge(p.root, {}, p.home), /no merge/);
}));
test('copying personal rules into a git project needs an explicit confirmation', async () => places(async p => {
  await mkdir(path.join(p.project, '.git')); await put(path.join(p.normal, 'CLAUDE.md'), '- Mail user@example.com\n'); await put(path.join(p.project, 'CLAUDE.md'), '- Theirs\n');
  const { comparison } = await openComparison(await open(p), 'CLAUDE.md', 'CLAUDE.md'); const right = buildResults(comparison, { 0: 'left' }).views[1];
  assert.equal(right.needsConsent, true); assert.match(right.warnings.join(' '), /git project.*email address/);
  await assert.rejects(saveMerge(p.root, buildResults(comparison, { 0: 'left' }), ['right'], false), /git project/); assert.equal(await read(p.project, 'CLAUDE.md'), '- Theirs\n');
  const removing = buildResults(comparison, { 1: 'left' }).views[1]; assert.equal(removing.needsConsent, false); assert.deepEqual(removing.warnings, ['Removes 1 rule from this file.']);
  await saveMerge(p.root, buildResults(comparison, { 0: 'left' }), ['right'], true); assert.equal(await read(p.project, 'CLAUDE.md'), '- Mail user@example.com\n- Theirs\n');
}));
test('files changed after the comparison or after the merge are never overwritten', async () => places(async p => {
  await put(path.join(p.normal, 'CLAUDE.md'), '- Mine\n'); await put(path.join(p.project, 'CLAUDE.md'), '- Theirs\n');
  const stale = (await openComparison(await open(p), 'CLAUDE.md', 'CLAUDE.md')).comparison; await put(path.join(p.normal, 'CLAUDE.md'), '- Edited\n');
  await assert.rejects(saveMerge(p.root, buildResults(stale, { 0: 'left' }), ['right'], false), /changed since/); assert.equal(await lastMerge(p.root, {}, p.home), null);
  const { comparison } = await openComparison(await open(p), 'CLAUDE.md', 'CLAUDE.md'); await saveMerge(p.root, buildResults(comparison, { 0: 'left', 1: 'right' }), ['left', 'right'], false); await put(path.join(p.project, 'CLAUDE.md'), '- Later\n');
  assert.deepEqual(await undoMerge(p.root, {}, p.home), { restored: 1, kept: 1 }); assert.deepEqual([await read(p.normal, 'CLAUDE.md'), await read(p.project, 'CLAUDE.md')], ['- Edited\n', '- Later\n']);
}));
test('only listed rule files of the chosen project can be compared', async () => places(async p => {
  await put(path.join(p.normal, 'rules', 'a.md'), '- One\n'); await put(path.join(p.normal, 'settings.json'), '{}'); await put(path.join(p.project, '.claude', 'rules', 'b.md'), '- Two\n'); await put(path.join(p.project, 'AGENTS.md'), '- Three\n');
  const project = await open(p);
  assert.deepEqual(project.left, [{ file: 'CLAUDE.md', exists: false }, { file: 'rules/a.md', exists: true }]); assert.deepEqual(project.right.map(o => [o.file, o.exists]), [['CLAUDE.md', false], ['AGENTS.md', true], ['.claude/rules/b.md', true]]); assert.equal(project.git, false);
  for (const file of ['settings.json', '../x.md', '', null, 'rules/b.md']) await assert.rejects(openComparison(project, file, 'AGENTS.md'));
  await assert.rejects(openComparison(project, 'CLAUDE.md', 'CLAUDE.md'), /nothing to compare/);
  const { comparison } = await openComparison(project, 'rules/a.md', 'CLAUDE.md');
  for (const bad of [null, { 0: 'both' }, { 9: 'left' }]) assert.throws(() => buildResults(comparison, bad));
  for (const sides of [[], ['other'], 'left', ['left']]) await assert.rejects(saveMerge(p.root, buildResults(comparison, { 0: 'left' }), sides, false));
  await saveMerge(p.root, buildResults(comparison, { 0: 'left' }), ['right'], false); assert.equal(await read(p.project, 'CLAUDE.md'), '- One\n');
  await undoMerge(p.root, {}, p.home); await assert.rejects(read(p.project, 'CLAUDE.md'));
  for (const folder of [p.home, p.normal, path.join(p.normal, 'rules'), p.root, '\\\\server\\share', 'relative', null]) await assert.rejects(openProject(p.root, folder, {}, p.home));
}));
test('linked rule files are not read or written', async t => places(async p => {
  const outside = path.join(p.home, 'outside'); await put(path.join(outside, 'secret.md'), 'outside text'); await put(path.join(p.project, 'CLAUDE.md'), '- Two\n');
  try { await symlink(outside, path.join(p.normal, 'rules'), 'junction'); } catch { t.skip('links unavailable'); return; }
  const project = await open(p); assert.deepEqual(project.left.map(o => o.file), ['CLAUDE.md']); assert.equal(project.notices.length, 1);
  await assert.rejects(openComparison(project, 'rules/secret.md', 'CLAUDE.md'));
}));
test('long text is checked and marked without freezing the app', async () => places(async p => {
  const words = (n: number, from: number) => Array.from({ length: n }, (_, i) => `w${(i * 7 + from) % 900}`).join(' ');
  await put(path.join(p.normal, 'CLAUDE.md'), Array.from({ length: 300 }, (_, i) => `- ${words(400, i)} left`).join('\n')); await put(path.join(p.project, 'CLAUDE.md'), Array.from({ length: 300 }, (_, i) => `- ${words(400, i)} right`).join('\n'));
  await put(path.join(p.normal, 'rules', 'long.md'), 'a'.repeat(500000)); await put(path.join(p.normal, 'rules', 'at.md'), 'a@'.repeat(250000)); await put(path.join(p.normal, 'rules', 'mail.md'), `${'a'.repeat(5000)},user@example.com`);
  const project = await open(p); let start = Date.now(); const marked = await openComparison(project, 'CLAUDE.md', 'CLAUDE.md'); assert.ok(Date.now() - start < 5000, `${Date.now() - start} ms`);
  assert.ok(marked.entries.some(e => e.kind === 'changed'));
  await put(path.join(p.project, 'CLAUDE.md'), '- Short\n'); start = Date.now();
  for (const [file, found] of [['rules/long.md', false], ['rules/at.md', false], ['rules/mail.md', true]] as const) {
    const { comparison, entries } = await openComparison(project, file, 'CLAUDE.md'); const own = entries.find(e => e.kind === 'left')!;
    assert.equal(/email/.test(buildResults(comparison, { [own.id]: 'left' }).views[1].warnings.join(' ')), found, file);
  }
  assert.ok(Date.now() - start < 3000, `${Date.now() - start} ms`);
}));
test('the comparison stores and logs no rule text in the window', async () => {
  for (const file of ['src/rules-diff.ts', 'src/rules-compare.ts', 'src/compare-handlers.ts', 'src/ui/compare.js']) assert.doesNotMatch(await readFile(path.join(process.cwd(), file), 'utf8'), /console\.|localStorage|credentials|innerHTML/);
});
