import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { AccountEmails } from '../account-emails';
import { DesktopFolders, folderId } from '../desktop-folders';
import { LoginLocator } from '../login-locations';

const uuid = '00000000-0000-4000-8000-000000000001', account = `account:${uuid}`;
async function setup(platform: string, work: (at: (name: string) => string, put: (name: string) => Promise<void>, locator: LoginLocator, emails: AccountEmails) => Promise<void>, extra: Record<string, string> = {}): Promise<void> {
  const base = await realpath(await mkdtemp(path.join(os.tmpdir(), 'cpm-locations-')));
  const at = (name: string) => path.join(base, name), root = at('Local/ClaudeProfileManager');
  const put = async (name: string) => { await mkdir(path.dirname(at(name)), { recursive: true }); await writeFile(at(name), 'SECRET'); };
  const emails = new AccountEmails(root), folders = new DesktopFolders({ root, project: at('project'), appData: at('Roaming'), localAppData: at('Local'), home: base });
  const env = platform === 'win32' ? { LOCALAPPDATA: at('Local'), APPDATA: at('Roaming') } : {};
  try { await work(at, put, new LoginLocator({ platform, home: base, root, env: { ...env, ...extra } }, folders, emails), emails); } finally { await rm(base, { recursive: true, force: true }); }
}
test('Windows: existing logins are listed per account with names and dates only', () => setup('win32', async (at, put, locator, emails) => {
  await emails.set(account, 'name@example.com');
  const family = 'claude_0123456789abc', own = `ClaudeAccount-${folderId('name@example.com')}`, other = `ClaudeAccount-${folderId('gone@example.com')}`;
  for (const file of [`Local/Claude-Data/${family}/config.json`, `Local/Claude-Data/${family}/Network/Cookies`, `Local/Packages/${family}/LocalCache/Roaming/Claude/Local State`, `Roaming/${own}/Local State`, `Roaming/${other}/config.json`,
    'Local/ClaudeProfileManager/desktop/existing/config.json', `Local/ClaudeProfileManager/profiles/${uuid}/code/.credentials.json`, '.claude/.credentials.json']) await put(file);
  await mkdir(at('Local/ClaudeProfileManager/profiles/00000000-0000-4000-8000-000000000002/code'), { recursive: true });
  const { entries } = await locator.list();
  assert.deepEqual(entries.map(item => [item.accountId, item.product, path.relative(at('.'), item.path)]), [
    ['account:existing', 'desktop', `Local/Claude-Data/${family}`], ['account:existing', 'desktop', `Local/Packages/${family}/LocalCache/Roaming/Claude`], [account, 'desktop', `Roaming/${own}`], [null, 'desktop', `Roaming/${other}`],
    ['account:existing', 'desktop', 'Local/ClaudeProfileManager/desktop/existing'], ['account:existing', 'code', '.claude'], [account, 'code', `Local/ClaudeProfileManager/profiles/${uuid}/code`]
  ].map(([id, product, folder]) => [id, product, path.normalize(folder as string)]));
  assert.deepEqual(entries[0].files.map(file => file.name), ['config.json', 'Network/Cookies']); assert.match(entries[1].note, /Older/);
  assert.ok(!JSON.stringify(entries).includes('SECRET'));
  await writeFile(at('Local/ClaudeProfileManager/account-emails.json'), 'broken');
  const damaged = await locator.list(); assert.equal(damaged.incomplete, true); assert.equal(damaged.entries.length, entries.length); assert.equal(damaged.entries[2].accountId, null);
  assert.doesNotMatch(await readFile(path.join(process.cwd(), 'src/login-locations.ts'), 'utf8'), /readFile|createReadStream|\bopen\(/);
}));
test('Ubuntu: the normal Desktop and Claude Code folders are found', () => setup('linux', async (at, put, locator) => {
  await put('.config/Claude/config.json'); await put('.claude/.credentials.json');
  assert.deepEqual((await locator.list()).entries.map(item => item.path), [at('.config/Claude'), at('.claude')]);
}));
test('only a listed folder that is still a real folder can be opened', () => setup('linux', async (at, put, locator) => {
  await put('.claude/.credentials.json');
  const [entry] = (await locator.list()).entries;
  assert.equal(await locator.resolve(entry.id), at('.claude'));
  for (const bad of [at('.claude'), '', undefined, '../x']) await assert.rejects(locator.resolve(bad), /no longer there/);
  await rm(at('.claude'), { recursive: true }); await mkdir(at('elsewhere')); await symlink(at('elsewhere'), at('.claude'), 'junction');
  await assert.rejects(locator.resolve(entry.id), /no longer there/);
}));
