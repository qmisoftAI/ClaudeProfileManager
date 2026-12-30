import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createSettings, planSettings, protectedFolders, type Protected } from '../settings-create';
import { inspectProjectSettings } from '../settings-preview';

const SHARED = '.claude/settings.json', LOCAL = '.claude/settings.local.json', IGNORE = '.claude/.gitignore';
async function withProject(work: (project: string, guard: Protected, root: string) => Promise<void>): Promise<void> {
  const root = await mkdtemp(path.join(process.cwd(), '.test-create-'));
  try {
    const project = path.join(root, 'project'), home = path.join(root, 'home'), data = path.join(root, 'data');
    for (const folder of [project, path.join(home, '.claude'), data]) await mkdir(folder, { recursive: true });
    await work(project, protectedFolders(data, {}, home), root);
  } finally { await rm(root, { recursive: true, force: true }); }
}
const at = (project: string, file: string) => path.join(project, ...file.split('/'));

test('planning writes nothing; creating writes exactly the shown text', () => withProject(async (project, guard) => {
  const plan = await planSettings(project, guard);
  assert.deepEqual(plan.items.map(item => item.file), [SHARED, LOCAL, IGNORE]);
  assert.deepEqual(await readdir(project), []);
  const result = await createSettings(plan, [SHARED, LOCAL], guard);
  assert.deepEqual(result.failed, []); assert.deepEqual([...result.created].sort(), [IGNORE, SHARED, LOCAL].sort());
  for (const item of plan.items) assert.equal(await readFile(at(project, item.file), 'utf8'), item.text);
  assert.deepEqual((await inspectProjectSettings(project)).files.map(file => file.state), ['read', 'read']);
  assert.deepEqual((await planSettings(project, guard)).items, []);
}));
test('starter content holds only the documented keys and nothing about an account', () => withProject(async (project, guard) => {
  const [shared, local, ignore] = (await planSettings(project, guard)).items;
  assert.deepEqual(JSON.parse(shared.text), { $schema: 'https://json.schemastore.org/claude-code-settings.json', permissions: { deny: ['Read(.env)', 'Read(.env.*)'] } });
  assert.deepEqual(JSON.parse(local.text), { $schema: 'https://json.schemastore.org/claude-code-settings.json', permissions: { allow: [] } });
  assert.equal(ignore.text, 'settings.local.json\n');
}));
test('existing files are never changed, also when they appear after the preview', () => withProject(async (project, guard) => {
  await mkdir(path.join(project, '.claude')); await writeFile(at(project, SHARED), 'mine');
  const plan = await planSettings(project, guard);
  assert.deepEqual(plan.items.map(item => item.file), [LOCAL, IGNORE]);
  await writeFile(at(project, LOCAL), 'later');
  const result = await createSettings(plan, [LOCAL], guard);
  assert.deepEqual(result, { created: [IGNORE], failed: [LOCAL] });
  assert.equal(await readFile(at(project, SHARED), 'utf8'), 'mine'); assert.equal(await readFile(at(project, LOCAL), 'utf8'), 'later');
}));
test('the personal file is not created when its ignore file cannot be', () => withProject(async (project, guard) => {
  const plan = await planSettings(project, guard);
  await mkdir(path.join(project, '.claude')); await writeFile(at(project, IGNORE), 'other');
  const result = await createSettings(plan, [LOCAL], guard);
  assert.deepEqual(result.created, []); assert.ok(result.failed.includes(LOCAL)); assert.equal(await readFile(at(project, IGNORE), 'utf8'), 'other');
}));
test('an existing ignore file is left alone, with a hint only if the line is missing', () => withProject(async (project, guard) => {
  await mkdir(path.join(project, '.claude')); await writeFile(at(project, IGNORE), 'cache/\r\n');
  const plan = await planSettings(project, guard);
  assert.equal(plan.notices.length, 1); assert.ok(!plan.items.some(item => item.file === IGNORE));
  await writeFile(at(project, IGNORE), 'cache/\r\nsettings.local.json\r\n');
  assert.equal((await planSettings(project, guard)).notices.length, 0);
}));
test('only files of the plan can be created', () => withProject(async (project, guard) => {
  const plan = await planSettings(project, guard);
  for (const files of [undefined, [], ['../outside.json'], [SHARED, 'CLAUDE.md']]) await assert.rejects(createSettings(plan, files, guard), /Tick at least one/);
  assert.deepEqual(await readdir(project), []);
}));
test('own login, app data and .claude folders are refused', () => withProject(async (project, guard, root) => {
  const own = path.join(root, 'own-config'); await mkdir(path.join(guard.data, 'profiles', 'x'), { recursive: true }); await mkdir(own); await mkdir(path.join(project, '.claude'));
  const custom = protectedFolders(guard.data, { CLAUDE_CONFIG_DIR: own }, path.join(root, 'home'));
  for (const folder of [path.join(root, 'home'), path.join(root, 'home', '.claude'), own, path.join(guard.data, 'profiles', 'x'), path.join(project, '.claude')]) await assert.rejects(planSettings(folder, custom), /project/);
}));
test('a linked .claude folder is refused', async t => withProject(async (project, guard, root) => {
  await mkdir(path.join(root, 'elsewhere'));
  try { await symlink(path.join(root, 'elsewhere'), path.join(project, '.claude'), 'junction'); } catch { t.skip('Links cannot be created here.'); return; }
  await assert.rejects(planSettings(project, guard), /linked/); assert.deepEqual(await readdir(path.join(root, 'elsewhere')), []);
}));
