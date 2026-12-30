import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { projectSettings, inspectProjectSettings } from '../settings-preview';

test('settings preview never returns environment values, commands, custom strings or rule contents', () => {
  const projected = projectSettings({ model: 'sk-ant-fake-secret', env: { ANTHROPIC_API_KEY: 'env-secret' }, apiKeyHelper: 'command-secret', permissions: { defaultMode: 'plan', allow: ['rule-secret'] }, hooks: { 'private-event': [{ command: 'hook-secret' }] }, mcpServers: { 'private-server': { token: 'mcp-secret' } }, customField: 'custom-secret' });
  const text = JSON.stringify(projected);
  for (const secret of ['sk-ant-fake-secret', 'env-secret', 'command-secret', 'rule-secret', 'hook-secret', 'mcp-secret', 'custom-secret', 'private-event', 'private-server']) assert.ok(!text.includes(secret));
  assert.ok(projected.fields.some(field => field.name === 'permissions.defaultMode' && field.value === 'plan'));
  assert.equal(projected.omittedTopLevelFields, 2);
});
test('selected-folder preview reads only known files, leaves bytes unchanged, and handles absent/invalid/oversize files', async () => {
  const root = await mkdtemp(path.join(process.cwd(), '.test-settings-'));
  try {
    await mkdir(path.join(root, '.claude'));
    const target = path.join(root, '.claude', 'settings.json');
    const original = JSON.stringify({ model: 'sonnet', disableAllHooks: true, env: { secret: 'never-return' } });
    await writeFile(target, original);
    const preview = await inspectProjectSettings(root);
    assert.equal(preview.files[0].state, 'read'); assert.equal(preview.files[1].state, 'missing');
    assert.equal(await readFile(target, 'utf8'), original);
    assert.ok(!JSON.stringify(preview).includes('never-return'));
    await writeFile(target, 'not json'); assert.equal((await inspectProjectSettings(root)).files[0].state, 'invalid-json');
    await writeFile(target, ' '.repeat(65537)); assert.equal((await inspectProjectSettings(root)).files[0].state, 'too-large');
  } finally { await rm(root, { recursive: true, force: true }); }
});
