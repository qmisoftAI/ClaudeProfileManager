import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { lstat, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

// Opens a terminal window on Linux and macOS that runs start-claude.sh, which becomes Claude Code.
export interface TerminalStart { login: string; folder: string; claude: string; mode: 'login' | 'session' }
export interface TerminalCommand { file: string; args: string[] }
type Env = Record<string, string | undefined>;

// Name of the program and what it needs before the command. The system's own choice comes first.
const LINUX: [string, string[]][] = [
  ['x-terminal-emulator', ['-e']], ['ptyxis', ['--new-window', '--']], ['kgx', ['--']], ['gnome-terminal', ['--']], ['konsole', ['-e']],
  ['xfce4-terminal', ['-x']], ['mate-terminal', ['-x']], ['alacritty', ['-e']], ['kitty', []], ['foot', []], ['xterm', ['-e']]
];
export async function linuxTerminals(env: Env, exists: (file: string) => Promise<boolean>): Promise<{ file: string; before: string[] }[]> {
  const folders = [...new Set([...(env.PATH || '').split(':'), '/usr/local/bin', '/usr/bin'])].filter(folder => folder.startsWith('/'));
  const found = [];
  for (const [name, before] of LINUX) for (const folder of folders) if (await exists(path.posix.join(folder, name))) { found.push({ file: path.posix.join(folder, name), before }); break; }
  return found;
}
export const shellQuote = (value: string): string => `'${value.replace(/'/g, `'\\''`)}'`;

const isFile = async (file: string): Promise<boolean> => { try { const info = await lstat(file); return info.isFile() || info.isSymbolicLink(); } catch { return false; } };
const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
// Resolves false when the program cannot be started or fails at once. A terminal that stays open or hands over to its server is fine.
function launch(command: TerminalCommand, env: Env, cwd: string): { failed: () => boolean } {
  let failed = false;
  const child = spawn(command.file, command.args, { env: env as NodeJS.ProcessEnv, cwd, detached: true, stdio: 'ignore' });
  child.on('error', () => { failed = true; });
  child.on('exit', code => { if (code) failed = true; });
  child.unref();
  return { failed: () => failed };
}
// Returns the process id of Claude Code, or null if no window confirmed it.
export async function openTerminal(start: TerminalStart, options: { script: string; root: string; env: Env; platform?: string; wait?: number; terminals?: { file: string; before: string[] }[] }): Promise<number | null> {
  const run = path.join(options.root, 'run', randomUUID()), pidFile = path.join(run, 'pid');
  await mkdir(run, { recursive: true, mode: 0o700 });
  const command = ['/bin/sh', options.script, pidFile, start.login, start.folder, start.claude, start.mode];
  try {
    const commands: TerminalCommand[] = [];
    if ((options.platform ?? process.platform) === 'darwin' && !options.terminals) {
      // Terminal opens a file without arguments, so the command is written into a private one. It holds paths only.
      const file = path.join(run, 'Claude Code.command');
      await writeFile(file, `#!/bin/sh\nexec ${command.map(shellQuote).join(' ')}\n`, { mode: 0o700, flag: 'wx' });
      commands.push({ file: '/usr/bin/open', args: ['-a', 'Terminal', file] });
    } else for (const { file, before } of options.terminals ?? await linuxTerminals(options.env, isFile)) commands.push({ file, args: [...before, ...command] });
    for (const item of commands) {
      const window = launch(item, options.env, start.folder), deadline = Date.now() + (options.wait ?? 20000);
      while (Date.now() < deadline) {
        const pid = Number((await readFile(pidFile, 'utf8').catch(() => '')).trim());
        if (Number.isSafeInteger(pid) && pid > 1) return pid;
        // The next terminal is tried only after a clear failure, so that two windows never open.
        if (window.failed()) break;
        await pause(150);
      }
      if (!window.failed()) return null;
    }
    return null;
  } finally { await rm(run, { recursive: true, force: true }); }
}
