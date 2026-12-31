import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, renameSync } from 'node:fs';
import { access, constants, lstat, mkdir, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { inspectPath, processStart } from './diagnostics';
import { openTerminal } from './terminal';

// Starts Claude Code under an added account. The existing login is only ever asked for its status, on request.
export interface StartedInstance { accountId: string; pid: number; started: string }
// Shown in the window only. Never log, export or store these; there is no token among them.
export interface SignInStatus { signedIn: boolean; method: string; email: string; organization: string; plan: string; loginEnds: string; folder: string }
export class LaunchError extends Error {}

const ACCOUNT_ID = /^account:([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/;
const METHODS = ['none', 'claude.ai', 'oauth_token', 'api_key', 'api_key_helper', 'third_party'];
type Env = Record<string, string | undefined>;

// Account data must never sit inside the repository, not even in a git-ignored folder.
export function dataRoot(projectRoot: string, platform: string = process.platform, env: Env = process.env, home = os.homedir()): string {
  const p = platform === 'win32' ? path.win32 : path.posix;
  const base = platform === 'win32' ? env.LOCALAPPDATA || p.join(home, 'AppData', 'Local')
    : platform === 'darwin' ? p.join(home, 'Library', 'Application Support') : env.XDG_DATA_HOME || p.join(home, '.local', 'share');
  const root = p.join(base, 'ClaudeProfileManager');
  const relative = p.relative(projectRoot, root);
  if (!p.isAbsolute(root) || !relative || (relative !== '..' && !relative.startsWith('..' + p.sep) && !p.isAbsolute(relative))) throw new LaunchError('Account data must be stored outside the project folder.');
  return root;
}
// Earlier versions kept the account list in the project's .runtime folder. Move it out, without leaving a copy behind.
export function moveLegacyStorage(projectRoot: string, sessionData: string): boolean {
  const source = path.join(projectRoot, '.runtime', 'session', 'Local Storage');
  const target = path.join(sessionData, 'Local Storage');
  if (!existsSync(source) || existsSync(target)) return false;
  mkdirSync(sessionData, { recursive: true });
  try { renameSync(source, target); return true; } catch { return false; }
}
export function loginFolder(root: string, accountId: unknown): string {
  const match = typeof accountId === 'string' ? ACCOUNT_ID.exec(accountId) : null;
  if (!match) throw new LaunchError('Only added accounts can be started here.');
  return path.join(root, 'profiles', match[1], 'code');
}
// Inherited credentials, provider switches and CLAUDE_CONFIG_DIR would override the chosen account's own login.
export function childEnvironment(env: Env, configDirectory: string): Env {
  const result: Env = {};
  for (const [name, value] of Object.entries(env)) {
    if (/^(ANTHROPIC_|CLAUDE|AWS_BEARER_TOKEN_BEDROCK$)/i.test(name) && !/^CLAUDE_CODE_GIT_BASH_PATH$/i.test(name)) continue;
    result[name] = value;
  }
  result.CLAUDE_CONFIG_DIR = configDirectory;
  return result;
}
async function isPlainFile(target: string): Promise<boolean> {
  try { return (await lstat(target)).isFile(); } catch { return false; }
}
// Linux and macOS: Anthropic's installer, Homebrew and npm all put a link named "claude" there. The link itself is started, so that updates apply.
async function isProgram(target: string): Promise<boolean> {
  try { if (!(await stat(target)).isFile()) return false; await access(target, constants.X_OK); return true; } catch { return false; }
}
// On Windows only the native claude.exe is supported: a script shim would need a shell and hide the real process.
export async function findClaude(env: Env = process.env, home = os.homedir()): Promise<string> {
  const windows = process.platform === 'win32';
  const searchPath = Object.entries(env).find(([name]) => name.toUpperCase() === 'PATH')?.[1] || '';
  const folders = [path.join(home, '.local', 'bin'), ...searchPath.split(path.delimiter)].filter(folder => path.isAbsolute(folder) && !/[\\/]WindowsApps([\\/]|$)/i.test(folder));
  // An app started from the desktop often gets a short PATH without these.
  if (!windows) folders.push('/usr/local/bin', '/opt/homebrew/bin', '/usr/bin');
  for (const folder of folders) {
    const candidate = path.join(folder, windows ? 'claude.exe' : 'claude');
    if (await (windows ? isPlainFile : isProgram)(candidate)) return candidate;
  }
  throw new LaunchError(windows ? 'Claude Code (claude.exe) was not found. npm-installed versions are not supported yet.' : 'Claude Code was not found. Install it, or check that the command "claude" works in a terminal.');
}
export async function usableFolder(value: unknown): Promise<string | null> {
  if (typeof value !== 'string' || !value.trim() || value.length > 240) return null;
  const folder = value.trim();
  // Network paths are refused: opening one can send Windows credentials to another machine.
  if (!path.isAbsolute(folder) || /^[\\/]{2}/.test(folder) || /[\u0000-\u001f"]/.test(folder)) return null;
  try { return (await lstat(folder)).isDirectory() ? path.resolve(folder) : null; } catch { return null; }
}
async function prepareLoginFolder(folder: string): Promise<void> {
  await mkdir(folder, { recursive: true, mode: 0o700 });
  if (await inspectPath(folder) !== 'present') throw new LaunchError('The account folder is linked or not accessible. Nothing was started.');
}
function run(executable: string, args: string[], env: Env, cwd: string): Promise<{ code: number; stdout: string }> {
  return new Promise((resolve, reject) => execFile(executable, args, { env: env as NodeJS.ProcessEnv, cwd, windowsHide: true, timeout: 30000, maxBuffer: 256 * 1024, encoding: 'utf8' }, (error, stdout) => {
    if (error && typeof error.code !== 'number') reject(new LaunchError('The command could not be run.'));
    else resolve({ code: error ? Number(error.code) : 0, stdout });
  }));
}
async function openWindow(root: string, accountId: string, folder: string | null, mode: 'login' | 'session'): Promise<StartedInstance> {
  const login = loginFolder(root, accountId);
  const claude = await findClaude();
  await prepareLoginFolder(login);
  folder ??= login;
  if (process.platform !== 'win32') {
    const pid = await openTerminal({ login, folder, claude, mode }, { script: path.join(__dirname, 'start-claude.sh'), root, env: childEnvironment(process.env, login) });
    if (!pid) throw new LaunchError('No terminal window confirmed that Claude Code started. Check whether a new window opened before trying again.');
    return { accountId, pid, started: await processStart(pid) || new Date().toISOString() };
  }
  const shell = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const env = { ...childEnvironment(process.env, login), CPM_START_FILE: claude, CPM_START_FOLDER: folder, CPM_START_MODE: mode };
  const { code, stdout } = await run(shell, ['-NoLogo', '-NoProfile', '-NonInteractive', '-File', path.join(__dirname, 'start-claude.ps1')], env, folder);
  const match = /^\uFEFF?(\d{1,10}) (\d{4}-\d\d-\d\dT[\d:.]+Z)\s*$/.exec(stdout);
  if (code !== 0 || !match) throw new LaunchError('Windows could not confirm that Claude Code started. Check whether a new window opened before trying again.');
  return { accountId, pid: Number(match[1]), started: match[2] };
}
// A session may only start under a confirmed login, whatever the window shows.
export async function startClaude(root: string, accountId: string, folder: string): Promise<StartedInstance> {
  if (!(await checkSignIn(root, accountId)).signedIn) throw new LaunchError('This account is not signed in. Sign in first.');
  return openWindow(root, accountId, folder, 'session');
}
const running = (pid: number): boolean => { try { process.kill(pid, 0); return true; } catch (error) { return (error as NodeJS.ErrnoException).code === 'EPERM'; } };
// Opens only `claude auth login`, waits until the user has finished or closed it, then asks for the result.
export async function signIn(root: string, accountId: string): Promise<SignInStatus> {
  const { pid } = await openWindow(root, accountId, null, 'login');
  const deadline = Date.now() + 15 * 60000;
  while (running(pid)) {
    if (Date.now() > deadline) throw new LaunchError('The sign-in window has been open for a long time. Finish there, then press Check sign-in.');
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
  return checkSignIn(root, accountId);
}
const NOT_SIGNED_IN = { signedIn: false, method: 'none', email: '', organization: '', plan: '', loginEnds: '' };
const text = (value: unknown): string => typeof value === 'string' && value.length <= 200 ? value.replace(/[\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u2028-\u202e\u2066-\u2069]/g, '\uFFFD') : '';
// `claude auth status` is the documented status command. It reports the stored login; it does not contact Anthropic.
export function readSignIn(stdout: string, code: number, login: string | null): SignInStatus {
  let data: Record<string, unknown>;
  try { data = JSON.parse(stdout); } catch { throw new LaunchError('Claude Code returned no readable sign-in status.'); }
  const normal = (value: string) => process.platform === 'win32' ? path.resolve(value).toLowerCase() : path.resolve(value);
  if (login === null) login = text(data.configDirectory);
  else if (typeof data.configDirectory !== 'string' || normal(data.configDirectory) !== normal(login)) throw new LaunchError('Claude Code did not confirm the separate login folder. Update Claude Code and check again.');
  if (code !== 0 || data.loggedIn !== true) return { ...NOT_SIGNED_IN, folder: login };
  const ends = text(data.loginExpiresAt);
  return { signedIn: true, method: METHODS.includes(String(data.authMethod)) ? String(data.authMethod) : 'unknown', email: text(data.email), organization: text(data.orgName), plan: text(data.subscriptionType), loginEnds: Number.isFinite(Date.parse(ends)) ? ends : '', folder: login };
}
// The existing login keeps its own environment and folder. Run only when the user presses Check sign-in for it.
export const EXISTING_LOGIN = 'account:existing';
export async function checkExistingLogin(claude?: string): Promise<SignInStatus> {
  const { code, stdout } = await run(claude || await findClaude(), ['auth', 'status'], process.env, os.homedir());
  return readSignIn(stdout, code, null);
}
export async function checkSignIn(root: string, accountId: string, claude?: string): Promise<SignInStatus> {
  const login = loginFolder(root, accountId);
  // An account that was never started has no folder yet; do not create one just to look.
  if (await inspectPath(login) === 'missing') return { ...NOT_SIGNED_IN, folder: login };
  await prepareLoginFolder(login);
  const { code, stdout } = await run(claude || await findClaude(), ['auth', 'status'], childEnvironment(process.env, login), login);
  return readSignIn(stdout, code, login);
}
