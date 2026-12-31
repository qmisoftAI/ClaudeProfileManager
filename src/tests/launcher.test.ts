import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { chmod, mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile, access } from 'node:fs/promises';
import path from 'node:path';
import { readProcessList } from '../diagnostics';
import { linuxTerminals, openTerminal, shellQuote } from '../terminal';
import { checkExistingLogin, checkSignIn, childEnvironment, findClaude, startClaude, dataRoot, loginFolder, moveLegacyStorage, readSignIn, usableFolder } from '../launcher';

const id = `account:${randomUUID()}`;
async function temporary(work: (root: string) => Promise<void>): Promise<void> {
  const root = await mkdtemp(path.join(process.cwd(), '.test-launcher-'));
  try { await work(root); } finally { await rm(root, { recursive: true, force: true }); }
}
test('account data is stored outside the repository on every platform', () => {
  assert.equal(dataRoot('C:\\work\\repo', 'win32', { LOCALAPPDATA: 'C:\\Users\\Alice\\AppData\\Local' }, 'C:\\Users\\Alice'), 'C:\\Users\\Alice\\AppData\\Local\\ClaudeProfileManager');
  assert.equal(dataRoot('/work/repo', 'linux', {}, '/home/alice'), '/home/alice/.local/share/ClaudeProfileManager');
  assert.throws(() => dataRoot('C:\\work\\repo', 'win32', { LOCALAPPDATA: 'C:\\work\\repo\\.runtime' }, 'C:\\Users\\Alice'));
  assert.throws(() => dataRoot('/work/repo', 'linux', { XDG_DATA_HOME: '/work/repo' }, '/home/alice'));
});
test('only generated account ids map to a login folder; the existing login never does', () => {
  assert.equal(loginFolder('/data', id), path.join('/data', 'profiles', id.slice(8), 'code'));
  for (const bad of ['account:existing', 'account:../../.claude', `${id}/..`, `draft:${randomUUID()}`, '', null, {}]) assert.throws(() => loginFolder('/data', bad));
});
test('inherited credentials, providers and config folder never reach the started process', () => {
  const source = { Path: 'C:\\bin', ANTHROPIC_API_KEY: 'x', anthropic_auth_token: 'x', CLAUDE_CODE_OAUTH_TOKEN: 'x', CLAUDE_CODE_USE_BEDROCK: '1', CLAUDECODE: '1', Claude_Config_Dir: 'C:\\Users\\Alice\\.claude', AWS_BEARER_TOKEN_BEDROCK: 'x', CLAUDE_CODE_GIT_BASH_PATH: 'C:\\git\\bash.exe' };
  const before = JSON.stringify(source);
  assert.deepEqual(childEnvironment(source, 'D:\\login'), { Path: 'C:\\bin', CLAUDE_CODE_GIT_BASH_PATH: 'C:\\git\\bash.exe', CLAUDE_CONFIG_DIR: 'D:\\login' });
  assert.equal(JSON.stringify(source), before);
});
test('relative, network, linked, missing and malformed folders are not used', async () => temporary(async root => {
  assert.equal(await usableFolder(root), root);
  for (const bad of ['relative', '\\\\server\\share', '//server/share', path.join(root, 'missing'), `${root}"`, '', undefined]) assert.equal(await usableFolder(bad), null);
  try { await symlink(root, path.join(root, 'link'), 'junction'); } catch { return; }
  assert.equal(await usableFolder(path.join(root, 'link')), null);
}));
test('sign-in status needs a confirmed separate folder and returns only the listed details', () => {
  const login = path.resolve('/data/profiles/x/code');
  const reply = (extra: object) => JSON.stringify({ loggedIn: true, authMethod: 'claude.ai', configDirectory: login, email: 'user@example.com', orgName: 'Example\u202eOrg', subscriptionType: 'pro', loginExpiresAt: '2027-01-05T10:00:00Z', orgId: 'private', accessToken: 'private', ...extra });
  const signedOut = { signedIn: false, method: 'none', email: '', organization: '', plan: '', loginEnds: '', folder: login };
  assert.deepEqual(readSignIn(reply({}), 0, login), { signedIn: true, method: 'claude.ai', email: 'user@example.com', organization: 'Example\uFFFDOrg', plan: 'pro', loginEnds: '2027-01-05T10:00:00Z', folder: login });
  assert.deepEqual(readSignIn(reply({ loggedIn: false, authMethod: 'none' }), 1, login), signedOut);
  assert.deepEqual(readSignIn(reply({}), 1, login), signedOut);
  const odd = readSignIn(reply({ authMethod: 'other', email: 7, orgName: 'x'.repeat(201), loginExpiresAt: 'soon' }), 0, login);
  assert.deepEqual([odd.method, odd.email, odd.organization, odd.loginEnds], ['unknown', '', '', '']);
  assert.throws(() => readSignIn(reply({ configDirectory: path.resolve('/home/alice/.claude') }), 0, login));
  assert.throws(() => readSignIn(reply({ configDirectory: undefined }), 0, login));
  assert.throws(() => readSignIn('not json', 0, login));
});
test('checking an account that was never started creates nothing', async () => temporary(async root => {
  assert.equal((await checkSignIn(root, id, path.join(root, 'must-not-run'))).signedIn, false);
  // A session is refused in the main process too, not only by the disabled button.
  await assert.rejects(startClaude(root, id, root), /Sign in first/);
  await assert.rejects(access(path.join(root, 'profiles')));
}));
test('the status command runs with the account folder and without inherited credentials', { skip: process.platform === 'win32' && 'uses a POSIX script fixture' }, async () => temporary(async root => {
  const login = loginFolder(root, id); await mkdir(login, { recursive: true });
  const fake = path.join(root, 'claude');
  await writeFile(fake, '#!/bin/sh\n[ "$*" = "auth status" ] && [ -z "$ANTHROPIC_API_KEY" ] || exit 9\necho "{\\"loggedIn\\":true,\\"authMethod\\":\\"claude.ai\\",\\"configDirectory\\":\\"$CLAUDE_CONFIG_DIR\\"}"\n'); await chmod(fake, 0o700);
  const previous = process.env.ANTHROPIC_API_KEY; process.env.ANTHROPIC_API_KEY = 'fixture';
  try { const result = await checkSignIn(root, id, fake); assert.equal(result.signedIn, true); assert.equal(result.folder, login); }
  finally { if (previous === undefined) delete process.env.ANTHROPIC_API_KEY; else process.env.ANTHROPIC_API_KEY = previous; }
}));
test('the existing login is asked with its own environment and only the status command', { skip: process.platform === 'win32' && 'uses a POSIX script fixture' }, async () => temporary(async root => {
  const fake = path.join(root, 'claude');
  await writeFile(fake, '#!/bin/sh\n[ "$*" = "auth status" ] && [ "$CLAUDE_CONFIG_DIR" = "/own/folder" ] || exit 9\necho "{\\"loggedIn\\":true,\\"email\\":\\"user@example.com\\",\\"configDirectory\\":\\"$CLAUDE_CONFIG_DIR\\"}"\n'); await chmod(fake, 0o700);
  const previous = process.env.CLAUDE_CONFIG_DIR; process.env.CLAUDE_CONFIG_DIR = '/own/folder';
  try { const result = await checkExistingLogin(fake); assert.deepEqual([result.signedIn, result.email, result.folder], [true, 'user@example.com', '/own/folder']); }
  finally { if (previous === undefined) delete process.env.CLAUDE_CONFIG_DIR; else process.env.CLAUDE_CONFIG_DIR = previous; }
}));
test('the earlier account list is moved out of the project, never copied or overwritten', async () => temporary(async root => {
  const old = path.join(root, '.runtime', 'session', 'Local Storage'); const target = path.join(root, 'outside');
  await mkdir(old, { recursive: true }); await writeFile(path.join(old, 'data'), 'list');
  assert.equal(moveLegacyStorage(root, target), true);
  assert.equal(await readFile(path.join(target, 'Local Storage', 'data'), 'utf8'), 'list');
  await assert.rejects(access(old));
  await mkdir(old); assert.equal(moveLegacyStorage(root, target), false);
}));
test('the Windows starter runs one given file, saves nothing and stops nothing', async () => {
  const source = await readFile(path.join(process.cwd(), 'tools/start-claude.ps1'), 'utf8');
  assert.doesNotMatch(source, /setx|SetEnvironmentVariable|Set-ItemProperty|Stop-Process|\.Kill\(|Invoke-Expression|ExecutionPolicy|\.credentials/i);
  assert.equal((source.match(/::Start\(/g) || []).length, 1);
  assert.match(source, /-eq 'login'\) \{ \$info\.Arguments = 'auth login' \}/);
});
const posix = { skip: process.platform === 'win32' && 'Linux and macOS only' };
test('Claude Code is found behind the link that its installer creates', posix, async () => temporary(async root => {
  const real = path.join(root, 'versions-1'), bin = path.join(root, '.local', 'bin'); await mkdir(bin, { recursive: true });
  await writeFile(real, '#!/bin/sh\n'); await symlink(real, path.join(bin, 'claude'));
  assert.notEqual(await findClaude({ PATH: '' }, root).catch(() => ''), path.join(bin, 'claude'), 'a file that cannot be run is skipped');
  await chmod(real, 0o700);
  assert.equal(await findClaude({ PATH: '' }, root), path.join(bin, 'claude'));
}));
test('the terminal script becomes Claude with the account folder and without inherited credentials', posix, async () => temporary(async root => {
  const folder = path.join(root, "it's a $(folder)"), login = path.join(root, 'login'), log = path.join(root, 'log'), fake = path.join(root, 'claude');
  await mkdir(folder); await mkdir(login);
  await writeFile(fake, `#!/bin/sh\nprintf '%s|%s|%s|%s|%s|%s' "$$" "$PWD" "$CLAUDE_CONFIG_DIR" "$ANTHROPIC_API_KEY$CLAUDE_CODE_OAUTH_TOKEN" "$KEPT" "$*" > '${log}.new'; mv '${log}.new' '${log}'\n`); await chmod(fake, 0o700);
  // Stands in for a terminal whose server brings its own environment.
  const terminal = path.join(root, 'terminal'); await writeFile(terminal, '#!/bin/sh\nANTHROPIC_API_KEY=x CLAUDE_CODE_OAUTH_TOKEN=x CLAUDE_CONFIG_DIR=/other KEPT=yes exec "$@"\n'); await chmod(terminal, 0o700);
  const broken = path.join(root, 'broken'); await writeFile(broken, '#!/bin/sh\nexit 1\n'); await chmod(broken, 0o700);
  const options = { script: path.join(process.cwd(), 'tools/start-claude.sh'), root, env: { PATH: process.env.PATH }, wait: 5000, terminals: [{ file: broken, before: [] }, { file: terminal, before: [] }] };
  for (const [mode, args] of [['login', 'auth login'], ['session', '']] as const) {
    await rm(log, { force: true });
    const pid = await openTerminal({ login, folder, claude: fake, mode }, options);
    for (let i = 0; i < 100 && !(await readFile(log, 'utf8').catch(() => '')); i++) await new Promise(resolve => setTimeout(resolve, 50));
    assert.deepEqual((await readFile(log, 'utf8')).split('|'), [String(pid), folder, login, '', 'yes', args]);
  }
  assert.deepEqual(await readdir(path.join(root, 'run')), [], 'nothing is left behind');
  assert.equal(await openTerminal({ login, folder, claude: fake, mode: 'session' }, { ...options, terminals: [{ file: broken, before: [] }] }), null);
}));
test('paths stay single words in the file for the macOS Terminal', () => {
  assert.equal(shellQuote("/Users/o'neil/$(x) `y`"), "'/Users/o'\\''neil/$(x) `y`'");
});
test('the system terminal is preferred and relative PATH entries are ignored', async () => {
  const found = await linuxTerminals({ PATH: 'bin:/usr/bin' }, async file => ['/usr/bin/xterm', '/usr/bin/x-terminal-emulator', 'bin/konsole'].includes(file));
  assert.deepEqual(found.map(item => item.file), ['/usr/bin/x-terminal-emulator', '/usr/bin/xterm']);
});
test('the process list of Linux and macOS is read with start times', () => {
  const rows = readProcessList(' 42     1 Wed Dec 31 06:45:12 2026 /opt/My App/claude\n 7 1 Thu Jan  1 09:00:00 2026 sh\nnot a row\n');
  assert.deepEqual(rows.map(row => [row.pid, row.parentPid, row.name, row.started]), [[42, 1, 'claude', new Date(2026, 11, 31, 6, 45, 12).toISOString()], [7, 1, 'sh', new Date(2026, 0, 1, 9).toISOString()]]);
});
