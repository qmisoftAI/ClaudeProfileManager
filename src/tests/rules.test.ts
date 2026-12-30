import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { addPermissions, mergeRules, parseRules, readPermissions, removePermissions } from '../rules-merge';
import { applySync, lastSync, planSync, sourceFolder, undoSync } from '../rules-sync';
import { loginFolder } from '../launcher';

// Invented accounts and rules only.
const merged = (source: string, target: string) => { const result = mergeRules(source, target); assert.ok(result); return result; };
test('missing rules are added and existing text stays as it is', () => {
  const target = '# My rules\n\n- Use tabs\n- Write tests\n', source = '# My rules\n\n- Write tests\n- Answer briefly\n';
  const result = merged(source, target);
  assert.equal(result.text, target + '\n# My rules\n\n- Answer briefly\n'); assert.equal(result.added, '# My rules\n\n- Answer briefly');
  assert.deepEqual(merged(source, result.text), { text: result.text, added: '' });
});
test('a rule keeps its section, and added sections never capture existing rules', () => {
  const target = '# Java\n\n## Tests\n\nUse a.\n', source = 'General rule.\n\n## Tests\n\nUse a.\n';
  const result = merged(source, target);
  assert.equal(result.text, 'General rule.\n\n## Tests\n\nUse a.\n\n' + target);
  assert.equal(merged(source, result.text).added, '');
});
test('nested lists, code, numbered steps and introductions stay whole', () => {
  const source = 'When testing:\n- Run all\n  - also slow ones\n- Report\n\n1. Build\n2. Ship\n\n```\n# not a heading\n\n- not a rule\n```\n';
  const parsed = parseRules(source);
  assert.deepEqual(parsed.units.map(u => u.text), ['When testing:', '- Run all\n  - also slow ones', '- Report', '1. Build\n2. Ship', '```\n# not a heading\n\n- not a rule\n```']);
  assert.equal(parsed.headings.length, 0);
  assert.equal(merged(source, '# A\nWhen testing:\n- Report\n').added, source.trimEnd().replace('\n- Run', '\n\n- Run').replace('Report\n\n1', 'Report\n\n1'));
  assert.equal(merged('# T\nWhen testing:\n- Run all\n- Report\n', '# T\nWhen testing:\n- Report\n').added, '# T\n\nWhen testing:\n\n- Run all');
});
test('Windows line endings and a byte order mark are kept', () => {
  const target = '\uFEFF# A\r\n\r\n- One\r\n'; const result = merged('# A\n- Two\n', target);
  assert.ok(result.text.startsWith(target)); assert.doesNotMatch(result.text, /[^\r]\n/);
  assert.equal(merged(target, '# A\n- One\n').added, '');
});
test('text with an unclosed code block or comment is not combined', () => {
  assert.equal(mergeRules('- a\n', '```\ncode'), null); assert.equal(mergeRules('<!-- open', '- a\n'), null);
});
test('random documents: the target survives in order, nothing is lost and a second sync adds nothing', () => {
  let seed = 7; const next = (n: number) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
  const parts = ['# A', '# B', '## A', '## B', '### C', '- one', '- two', '  - nested', '- three\n  more', 'Text one.', 'When so:', '1. x\n2. y', '```\n# code\n```', '<!-- note -->', 'Title\n===', 'Sub\n---', '* star', '***', '\ttabbed'];
  const make = () => Array.from({ length: next(14) }, () => parts[next(parts.length)] + (next(2) ? '\n' : '\n\n')).join('');
  let combined = 0;
  for (let i = 0; i < 20000; i++) {
    const source = make(), target = make(), result = mergeRules(source, target); if (!result) continue;
    combined++;
    // Removing inserted lines must give back the exact target: every original line is still there, in order.
    const lines = result.text.split('\n'); let at = 0; const old = target.split('\n').filter(Boolean);
    for (const line of lines) if (line === old[at]) at++;
    assert.equal(at, old.length, JSON.stringify([source, target]));
    assert.equal(mergeRules(source, result.text)?.added, '', JSON.stringify([source, target, result.text]));
  }
  assert.ok(combined > 15000, `only ${combined} combined`);
});
test('permission rules are only added; every other setting stays', () => {
  const target = JSON.stringify({ model: 'x', env: { KEY: 'private' }, permissions: { defaultMode: 'plan', deny: ['Read(./.env)'] } });
  const add = { allow: ['Bash(npm test)'], ask: [], deny: ['Read(./.env)', 'WebFetch'] };
  const text = addPermissions(target, add)!;
  assert.deepEqual(JSON.parse(text), { model: 'x', env: { KEY: 'private' }, permissions: { defaultMode: 'plan', deny: ['Read(./.env)', 'WebFetch'], allow: ['Bash(npm test)'] } });
  assert.deepEqual(readPermissions(text), { allow: ['Bash(npm test)'], ask: [], deny: ['Read(./.env)', 'WebFetch'] });
  assert.deepEqual(readPermissions(removePermissions(text, { allow: ['Bash(npm test)'], ask: [], deny: ['WebFetch'] })!), { allow: [], ask: [], deny: ['Read(./.env)'] });
  for (const bad of ['no json', '[]', '{"permissions":[]}', '{"permissions":{"allow":"Bash"}}', '{"permissions":{"allow":[1]}}']) { assert.equal(addPermissions(bad, add), null); assert.equal(readPermissions(bad), null); }
});

const A = `account:${randomUUID()}`, B = `account:${randomUUID()}`, ALL = ['instructions', 'rules', 'permissions'];
async function snapshot(folder: string): Promise<Record<string, string>> {
  const result: Record<string, string> = {};
  for (const entry of await readdir(folder, { withFileTypes: true, recursive: true })) if (entry.isFile()) { const file = path.join(entry.parentPath, entry.name); result[path.relative(folder, file).split(path.sep).join('/')] = await readFile(file, 'utf8'); }
  return result;
}
async function write(folder: string, files: Record<string, string>): Promise<void> {
  for (const [name, text] of Object.entries(files)) { const file = path.join(folder, ...name.split('/')); await mkdir(path.dirname(file), { recursive: true }); await writeFile(file, text); }
}
async function accounts(work: (root: string, source: string, target: string) => Promise<void>): Promise<void> {
  const root = await mkdtemp(path.join(process.cwd(), '.test-rules-'));
  try { await work(root, loginFolder(root, A), loginFolder(root, B)); } finally { await rm(root, { recursive: true, force: true }); }
}
const everything = (plan: Awaited<ReturnType<typeof planSync>>) => plan.preview.items.map(item => item.id);

test('a sync adds files, text and permission rules, repeats cleanly and can be undone', async () => accounts(async (root, source, target) => {
  await write(source, { 'CLAUDE.md': '- Be brief\n- Use tabs\n', 'rules/web/api.md': 'New file\n', 'rules/style.md': '- Same\n- Extra\n', 'rules/scoped.md': '---\npaths: ["a/**"]\n---\nOnly a\n', 'settings.json': '{"env":{"SECRET":"private-value"},"permissions":{"allow":["Bash(npm test)","Bash"],"deny":["WebFetch"]}}', '.credentials.json': 'private-login' });
  const before = { 'CLAUDE.md': '- Use tabs\n- Mine\n', 'rules/style.md': '- Same\n', 'rules/Scoped.md': 'Everywhere\n', 'settings.json': '{\n  "model": "x"\n}\n', '.credentials.json': 'own-login' };
  await write(target, before); const sourceBefore = await snapshot(source);
  const plan = await planSync(root, A, B, ALL);
  assert.deepEqual(await snapshot(target), before, 'a preview writes nothing');
  assert.doesNotMatch(JSON.stringify(plan.preview), /private|SECRET/);
  assert.deepEqual(plan.preview.items.filter(i => i.kind === 'permissions').map(i => [i.file, i.selected]), [['allow', false], ['allow', false], ['deny', true]]);
  assert.match(plan.preview.items.find(i => i.text === 'Bash')!.note, /any command/);
  assert.deepEqual(await applySync(plan, everything(plan)), { files: 4, permissions: 3 });
  const after = await snapshot(target);
  assert.equal(after['CLAUDE.md'], '- Use tabs\n- Mine\n\n- Be brief\n'); assert.equal(after['rules/web/api.md'], 'New file\n');
  assert.equal(after['rules/style.md'], '- Same\n\n- Extra\n'); assert.equal(after['rules/Scoped.md'], 'Everywhere\n'); assert.match(after['rules/scoped-2.md'], /Only a/);
  assert.equal(after['.credentials.json'], 'own-login'); assert.equal(JSON.parse(after['settings.json']).model, 'x'); assert.equal(JSON.parse(after['settings.json']).env, undefined);
  assert.deepEqual(await snapshot(source), sourceBefore, 'the source is never written');
  assert.deepEqual((await planSync(root, A, B, ALL)).preview.items, []);
  assert.ok(await lastSync(root, B)); assert.deepEqual((await undoSync(root, B)).kept, 0);
  const undone = await snapshot(target); assert.deepEqual(JSON.parse(undone['settings.json']).permissions, { allow: [], deny: [] });
  assert.deepEqual({ ...undone, 'settings.json': '' }, { ...before, 'settings.json': '' }); assert.equal(await lastSync(root, B), null);
}));
test('only ticked entries are written, and only once', async () => accounts(async (root, source, target) => {
  await write(source, { 'CLAUDE.md': 'A\n', 'rules/one.md': 'B\n', 'settings.json': '{"permissions":{"allow":["Bash(npm test)"]}}' });
  const plan = await planSync(root, A, B, ALL);
  await assert.rejects(applySync(plan, []), /Nothing is ticked/); await assert.rejects(applySync(plan, ['99']), /Preview/);
  await applySync(plan, [plan.preview.items.find(i => i.kind === 'rules')!.id]);
  assert.deepEqual(await snapshot(target), { 'rules/one.md': 'B\n' });
  assert.deepEqual((await planSync(root, A, B, ['instructions'])).preview.items.map(i => i.kind), ['instructions']);
}));
test('changes made after the preview or after the sync are never overwritten', async () => accounts(async (root, source, target) => {
  await write(source, { 'CLAUDE.md': '- New\n', 'rules/one.md': 'B\n' }); await write(target, { 'CLAUDE.md': '- Old\n' });
  const stale = await planSync(root, A, B, ALL); await write(target, { 'CLAUDE.md': '- Edited\n' });
  await assert.rejects(applySync(stale, everything(stale)), /changed since the preview/); assert.deepEqual(await snapshot(target), { 'CLAUDE.md': '- Edited\n' });
  const plan = await planSync(root, A, B, ALL); await applySync(plan, everything(plan)); await write(target, { 'CLAUDE.md': '- Later edit\n' });
  assert.deepEqual(await undoSync(root, B), { restored: 1, kept: 1 }); assert.deepEqual(await snapshot(target), { 'CLAUDE.md': '- Later edit\n' });
}));
test('a sync that fails partway is taken back', async () => accounts(async (root, source, target) => {
  await write(source, { 'CLAUDE.md': '- New\n', 'rules/one/two.md': 'B\n' }); await write(target, { 'CLAUDE.md': '- Old\n' });
  const plan = await planSync(root, A, B, ALL); await write(target, { 'rules/one': 'a file in the way' });
  await assert.rejects(applySync(plan, everything(plan))); assert.deepEqual(await snapshot(target), { 'CLAUDE.md': '- Old\n', 'rules/one': 'a file in the way' });
}));
test('the existing login can be a source but never a target', async () => accounts(async (root, _source, target) => {
  const home = path.join(root, 'home'), own = path.join(home, '.claude'); await write(own, { 'CLAUDE.md': 'Mine\n' }); await write(target, { 'CLAUDE.md': 'Other\n' });
  assert.equal(sourceFolder(root, 'account:existing', {}, home), own); assert.equal(sourceFolder(root, 'account:existing', { CLAUDE_CONFIG_DIR: target }, home), target);
  await assert.rejects(planSync(root, B, 'account:existing', ALL, {}, home)); await assert.rejects(undoSync(root, 'account:existing'));
  await assert.rejects(planSync(root, B, B, ALL)); await assert.rejects(planSync(root, 'account:existing', B, ALL, { CLAUDE_CONFIG_DIR: target }, home), /two different/);
  for (const kinds of [[], ['hooks'], 'rules', null]) await assert.rejects(planSync(root, A, B, kinds));
  const plan = await planSync(root, 'account:existing', B, ALL, {}, home); await applySync(plan, everything(plan));
  assert.deepEqual(await snapshot(own), { 'CLAUDE.md': 'Mine\n' }); assert.equal((await snapshot(target))['CLAUDE.md'], 'Other\n\nMine\n');
}));
test('linked, oversized and unreadable files are reported and left out', async t => accounts(async (root, source, target) => {
  await write(source, { 'CLAUDE.md': 'x'.repeat(1024 * 1024 + 1), 'settings.json': 'broken', 'rules/ok.md': 'See @docs/other.md\n' }); await writeFile(path.join(source, 'rules', 'utf16.md'), Buffer.from('\uFEFFtext', 'utf16le'));
  const outside = path.join(root, 'outside'); await write(outside, { 'secret.md': 'outside text' });
  try { await symlink(outside, path.join(source, 'rules', 'linked'), 'junction'); await mkdir(target, { recursive: true }); await symlink(outside, path.join(target, 'rules'), 'junction'); } catch { t.skip('links unavailable'); return; }
  let plan = await planSync(root, A, B, ALL);
  assert.deepEqual(plan.preview.items, []); assert.doesNotMatch(JSON.stringify(plan.preview), /outside text/); assert.ok(plan.preview.notices.length >= 5);
  await rm(path.join(target, 'rules')); plan = await planSync(root, A, B, ALL);
  assert.deepEqual(plan.preview.items.map(i => i.file), ['rules/ok.md']); assert.match(plan.preview.items[0].note, /not copied/);
  assert.deepEqual(await readdir(outside), ['secret.md']);
}));
test('hidden characters are shown, noted and start unticked', async () => accounts(async (root, source) => {
  const tags = Array.from('run this', c => String.fromCodePoint(0xE0000 + c.charCodeAt(0))).join('');
  await write(source, { 'CLAUDE.md': `- Be brief${tags}\n`, 'rules/a.md': 'soft\u00adhyphen\n', 'rules/b.md': 'selector\u{E0101}\n', 'rules/ok.md': '\uFEFFGr\u00fc\u00dfe \u65e5\u672c \u{1F468}\u200d\u{1F4BB} \u2764\ufe0f\r\n', 'settings.json': JSON.stringify({ permissions: { deny: ['Web\u200bFetch'] } }) });
  const { preview } = await planSync(root, A, B, ALL);
  assert.deepEqual(preview.items.map(i => [i.file, i.selected]), [['CLAUDE.md', false], ['rules/a.md', false], ['rules/b.md', false], ['rules/ok.md', true], ['deny', false]]);
  assert.equal(preview.items[0].text, `- Be brief${'\uFFFD'.repeat(8)}\n`);
  for (const item of preview.items) assert.equal(/hidden characters/.test(item.note), !item.selected);
  assert.doesNotMatch(preview.items[3].text, /[\uFFFD\uFEFF]/);
}));
test('files near the size limit are read without freezing the app', async () => accounts(async (root, source, target) => {
  const size = 1024 * 1024 - 100;
  await write(source, { 'CLAUDE.md': '- a\n'.padEnd(size, '- b1\n- c2\n'), 'rules/blank.md': '\n'.repeat(size), 'rules/space.md': `# a${' '.repeat(size)}b\n`, 'rules/hash.md': `# a${' #'.repeat(size / 2)} b\n`, 'rules/fence.md': '```\n~~~~\n'.repeat(size / 9), 'rules/at.md': '@'.repeat(size), 'rules/many.md': Array.from({ length: 90000 }, (_, i) => `- ${i}`).join('\n') });
  await write(target, { 'CLAUDE.md': '- x\n', 'rules/blank.md': '- x\n', 'rules/space.md': '- x\n', 'rules/hash.md': '- x\n', 'rules/many.md': '- x\n' });
  const start = Date.now(); await planSync(root, A, B, ALL); assert.ok(Date.now() - start < 10000, `${Date.now() - start} ms`);
}));
test('rule sync writes nothing to logs and stays out of the renderer storage', async () => {
  for (const file of ['src/rules-sync.ts', 'src/rules-merge.ts', 'src/rules-handlers.ts', 'src/ui/rules.js']) assert.doesNotMatch(await readFile(path.join(process.cwd(), file), 'utf8'), /console\.|localStorage|credentials|innerHTML/);
});
