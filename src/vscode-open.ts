import { execFile, spawn } from 'node:child_process';
import { access, constants, lstat, stat } from 'node:fs/promises';
import path from 'node:path';
import { childEnvironment, LaunchError, type SignInStatus } from './launcher';

// Opens one project in VS Code under one account. The account reaches the window only through its environment:
// nothing about it is written into the project or into VS Code's settings.
type Env = Record<string, string | undefined>;
export interface CodeLauncher { find(): Promise<string>; running(): Promise<boolean>; start(program: string, args: string[], env: Env): Promise<void>; wait(ms: number): Promise<void> }

// `login` is the account's CLAUDE_CONFIG_DIR, or null for the login that is already on this computer.
// VS Code gives a new window the environment of the first one unless a value replaces it. So the existing login gets an
// explicit empty value, which Claude Code treats like a missing one.
export function windowEnvironment(env: Env, login: string | null): Env {
  const result = login === null ? { ...env, CLAUDE_CONFIG_DIR: env.CLAUDE_CONFIG_DIR ?? '' } : childEnvironment(env, login);
  // Removing a credential variable is not enough for the same reason: it is set to empty.
  for (const name of Object.keys(env)) if (!Object.hasOwn(result, name)) result[name] = '';
  for (const name of Object.keys(result)) if (/^(ELECTRON_|VSCODE_)/i.test(name)) delete result[name];
  // As VS Code's own `code` command does: without it, a VS Code that is already open ignores this environment.
  result.VSCODE_CLI = '1';
  return result;
}
// Says why the account of a project does not look right, or returns an empty text. The status command reports the stored login only.
export function accountProblem(status: Pick<SignInStatus, 'signedIn' | 'email'> | null, registered: string | undefined): string {
  if (!status) return 'The sign-in of this account could not be checked.';
  if (!status.signedIn) return 'This account is not signed in to Claude Code. VS Code will ask you to sign in: use the right account there.';
  if (!registered) return '';
  if (!status.email) return `Claude Code did not say which account is signed in. This project expects ${registered}.`;
  return status.email.toLowerCase() === registered.toLowerCase() ? '' : `This project expects ${registered}, but ${status.email} is signed in.`;
}
export async function openInCode(folder: string, login: string | null, launcher: CodeLauncher, env: Env = process.env): Promise<void> {
  const program = await launcher.find();
  if (login !== null && !await launcher.running()) {
    // Windows opened later inherit from the first one. Start VS Code normally first, so that they do not get this account.
    const plain: Env = {};
    for (const [name, value] of Object.entries(env)) if (!/^(ELECTRON_|VSCODE_)/i.test(name)) plain[name] = value;
    await launcher.start(program, [], plain);
    for (let turn = 0; turn < 20 && !await launcher.running(); turn++) await launcher.wait(500);
    await launcher.wait(3000);
  }
  await launcher.start(program, ['--new-window', folder], windowEnvironment(env, login));
}

const isFile = async (file: string): Promise<boolean> => { try { return (await stat(file)).isFile(); } catch { return false; } };
const output = (file: string, args: string[]): Promise<string> => new Promise((resolve, reject) => execFile(file, args, { windowsHide: true, timeout: 15000, maxBuffer: 4 * 1024 * 1024, encoding: 'utf8' }, (error, stdout) => error ? reject(error) : resolve(stdout)));
export function codeCandidates(env: Env, platform: string = process.platform): string[] {
  const windows = platform === 'win32', p = windows ? path.win32 : path.posix;
  const folders = (Object.entries(env).find(([name]) => name.toUpperCase() === 'PATH')?.[1] || '').split(p.delimiter).filter(folder => p.isAbsolute(folder) && !/^[\\/]{2}/.test(folder));
  if (windows) return [
    ...[env.LOCALAPPDATA && p.join(env.LOCALAPPDATA, 'Programs'), env.ProgramFiles].filter((base): base is string => Boolean(base)).map(base => p.join(base, 'Microsoft VS Code', 'Code.exe')),
    // The installer adds its bin folder, which holds only a script. The program is next to it.
    ...folders.filter(folder => /[\\/]bin[\\/]?$/i.test(folder)).map(folder => p.join(folder, '..', 'Code.exe'))
  ];
  return [...folders, '/usr/local/bin', '/opt/homebrew/bin', '/usr/bin', '/snap/bin'].map(folder => p.join(folder, 'code')).concat(platform === 'darwin' ? ['/Applications/Visual Studio Code.app/Contents/Resources/app/bin/code'] : []);
}
export const codeLauncher = (env: Env = process.env): CodeLauncher => ({
  async find() {
    for (const file of codeCandidates(env)) {
      if (process.platform === 'win32') { try { if ((await lstat(file)).isFile()) return file; } catch { /* Not here. */ } }
      else if (await isFile(file) && await access(file, constants.X_OK).then(() => true, () => false)) return file;
    }
    throw new LaunchError('VS Code was not found. Install it, or open the project folder in your editor yourself.');
  },
  async running() {
    if (process.platform === 'win32') return /"Code\.exe"/i.test(await output(path.join(env.SystemRoot || 'C:\\Windows', 'System32', 'tasklist.exe'), ['/FI', 'IMAGENAME eq Code.exe', '/FO', 'CSV', '/NH']));
    return (await output('/bin/ps', ['-axo', 'comm='])).split('\n').some(name => /(^|\/)code$|Visual Studio Code\.app\/Contents\/MacOS\//i.test(name.trim()));
  },
  start(program, args, childEnv) {
    return new Promise((resolve, reject) => {
      const child = spawn(program, args, { env: childEnv as NodeJS.ProcessEnv, detached: true, stdio: 'ignore' });
      child.once('error', () => reject(new LaunchError('VS Code could not be started.')));
      child.once('spawn', () => { child.unref(); resolve(); });
    });
  },
  wait: ms => new Promise(resolve => setTimeout(resolve, ms))
});
