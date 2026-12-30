import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, readdir, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { DesktopFolders, folderId } from '../desktop-folders';

const email = 'name@example.com';
async function setup(work: (base: string, folders: DesktopFolders, make: (name: string) => Promise<string>) => Promise<void>): Promise<void> {
  // Outside the project: a folder inside the repository is refused by design.
  const base = await realpath(await mkdtemp(path.join(os.tmpdir(), 'cpm-folders-')));
  const at = (name: string) => path.join(base, name);
  const make = async (name: string) => { await mkdir(at(name), { recursive: true }); return at(name); };
  try { await work(base, new DesktopFolders({ root: at('Local/ClaudeProfileManager'), project: at('project'), appData: at('Roaming'), localAppData: at('Local'), home: at('home') }), make); } finally { await rm(base, { recursive: true, force: true }); }
}
test('a chosen folder is remembered, leaves the old one alone and stores no e-mail', () => setup(async (base, folders, make) => {
  assert.deepEqual(await folders.show(email), { path: path.join(base, 'Roaming', `ClaudeAccount-${folderId(email)}`), isDefault: true, notes: [] });
  const first = await make('Roaming/one'), second = await make('Data/two');
  await folders.choose(email, first); assert.deepEqual(await readdir(first), ['.claude-profile-manager']); assert.equal(await readFile(path.join(first, '.claude-profile-manager'), 'utf8'), folderId(email)); await writeFile(path.join(first, 'Local State'), 'kept');
  const changed = await folders.choose(' Name@Example.com'.trim(), second);
  assert.equal(changed.path, second); assert.match(changed.notes.join(), /Cowork/); assert.deepEqual((await readdir(first)).sort(), ['.claude-profile-manager', 'Local State']);
  assert.ok(!(await readFile(path.join(base, 'Local/ClaudeProfileManager/desktop-folders.json'), 'utf8')).toLowerCase().includes('example'));
  assert.equal((await folders.choose(email, first)).path, first);
  assert.equal((await folders.reset(email)).isDefault, true);
}));
test('a running Desktop is recognised by the lockfile in its own folder only', () => setup(async (base, folders, make) => {
  assert.deepEqual(await folders.running([email, 'bad']), { normal: false, accounts: [false, false] });
  await writeFile(path.join(await make('Local/Claude-Data/claude_0123456789abc'), 'lockfile'), '');
  assert.deepEqual(await folders.running([email]), { normal: true, accounts: [false] });
  await writeFile(path.join(await make(`Local/Packages/Claude_0123456789abc/LocalCache/Roaming/ClaudeAccount-${folderId(email)}`), 'lockfile'), '');
  assert.deepEqual(await folders.running(['other@example.com', email]), { normal: true, accounts: [false, true] });
  await folders.choose(email, await make('chosen')); assert.deepEqual((await folders.running([email])).accounts, [false]);
}));
test('repositories, Claude folders, shared folders and folders with other files are refused', () => setup(async (base, folders, make) => {
  await make('repo/.git');
  await assert.rejects(folders.choose(email, await make('repo/deep/login')), /git repository/); await assert.rejects(folders.choose(email, await make('project/login')), /project folder/);
  for (const used of ['Local/Claude-Data/x', 'Local/Packages', 'home/.claude', 'Local/ClaudeProfileManager/desktop', 'Local']) await assert.rejects(folders.choose(email, await make(used)), /used by Claude/);
  await assert.rejects(folders.choose(email, '//server/share'), /cannot be used/); await assert.rejects(folders.choose(email, path.join(base, 'missing')), /cannot be used/);
  const full = await make('full'); await writeFile(path.join(full, 'letter.txt'), 'x'); await assert.rejects(folders.choose(email, full), /other files/);
  const own = await make('own'); await folders.choose(email, own); await assert.rejects(folders.choose('other@example.com', own), /Another account/);
  // Every Chromium or Electron app has a Local State file; it proves nothing.
  const chrome = await make('Chrome/User Data'); await writeFile(path.join(chrome, 'Local State'), '{}'); await assert.rejects(folders.choose(email, chrome), /other files/); assert.deepEqual(await readdir(chrome), ['Local State']);
  await assert.rejects(folders.choose('other@example.com', await make('own/inside')), /Another account/);
  const nested = await make('around/inner'); await folders.choose(email, nested); await assert.rejects(folders.choose('other@example.com', path.join(base, 'around')), /Another account/);
  await folders.choose(email, await make('elsewhere')); await assert.rejects(folders.choose('other@example.com', own), /other files/, 'a folder this account used before keeps belonging to it');
  const foreign = `Roaming/ClaudeAccount-${folderId('other@example.com')}`;
  await assert.rejects(folders.choose(email, await make(foreign)), /Another account/); await assert.rejects(folders.choose(email, await make(`${foreign}/inside`)), /Another account/);
  assert.equal((await folders.choose(email, await make(`Roaming/ClaudeAccount-${folderId(email)}`))).isDefault, true);
  await make('hidden/.git'); await make('hidden/target'); await symlink(path.join(base, 'hidden'), path.join(base, 'link'), 'junction'); await assert.rejects(folders.choose(email, path.join(base, 'link', 'target')), /git repository/);
  assert.match((await folders.choose(email, await make('OneDrive - Example/login'))).notes.join(), /cloud-synced/);
  await assert.rejects(folders.show('nobody'), /complete e-mail/);
}));
