import { randomUUID } from 'node:crypto';
import { copyFile, lstat, mkdir, open, readdir, readFile, rename, rm } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import path from 'node:path';
import { childEnvironment, EXISTING_LOGIN, LaunchError, loginFolder } from './launcher';

// Switches the account Claude Desktop opens with. Desktop keeps one login in one data folder, so that whole folder is
// moved aside and the chosen account's folder is put in its place. Contents are never opened, copied or deleted;
// only Desktop's own ".user-data*" location markers are carried over to a new folder.
export interface DesktopProcess { pid: number; name: string; started: string; kind: 'app' | 'task' | 'helper' | 'child' }
export interface DesktopInfo { installed: boolean; family: string; version: string; processes: DesktopProcess[] }
export interface DesktopHolders { cowork: boolean; holders: { pid: number; name: string; service: string }[] }
export interface DesktopControl { holders(folder: string): Promise<DesktopHolders>; stopCowork(): Promise<void>; info(): Promise<DesktopInfo>; close(tasks: number[], force: boolean): Promise<void>; closeHelpers(): Promise<void>; start(): Promise<void> }
export interface DesktopView { supported: boolean; active: string; prepared: string[] }
export interface DesktopPlan { id: string; accountId: string; version: string; firstUse: boolean; running: boolean; force: boolean; stopCowork: boolean; processes: DesktopProcess[] }
export interface DesktopResult { active: string; firstUse: boolean; restarted: boolean }
interface State { version: 1; live: string; active: string; switching?: { from: string; to: string; fresh: boolean } }

const FAMILY = /^Claude_[a-z0-9]{13}$/i;
// Chrome runs a small helper from Desktop's data folder and may restart it at any time. It is stopped, but is not Claude work.
const isDesktop = (item: DesktopProcess) => item.kind === 'app' || item.kind === 'task';
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const errorCode = (error: unknown) => (error as NodeJS.ErrnoException).code;

export function parkedFolder(root: string, accountId: unknown): string {
  // loginFolder refuses anything but a generated account id, so no caller text reaches the path.
  const name = accountId === EXISTING_LOGIN ? 'existing' : path.basename(path.dirname(loginFolder(root, accountId)));
  return path.join(root, 'desktop', name);
}
async function folderState(target: string): Promise<'missing' | 'folder'> {
  try {
    const info = await lstat(target);
    if (!info.isDirectory() || info.isSymbolicLink()) throw new LaunchError('A Claude Desktop folder is linked or not a normal folder. Nothing was changed.');
    return 'folder';
  } catch (error) { if (errorCode(error) === 'ENOENT') return 'missing'; throw error; }
}
const exists = async (target: string) => await folderState(target) === 'folder';
async function locked(folder: string): Promise<boolean> {
  try { await lstat(path.join(folder, 'lockfile')); return true; } catch (error) { return errorCode(error) !== 'ENOENT'; }
}

export class DesktopSwitch {
  private plan: { value: DesktopPlan; expires: number } | null = null;
  private busy = false;
  private stuck = false;
  private coworkHolds = false;
  constructor(private readonly root: string, private readonly localAppData: string, private readonly control: DesktopControl, private readonly pace = 1000) {}
  private get file() { return path.join(this.root, 'desktop.json'); }

  private async save(state: State): Promise<void> {
    await mkdir(this.root, { recursive: true });
    const temporary = `${this.file}.${randomUUID()}.tmp`;
    const handle = await open(temporary, 'wx', 0o600);
    try { await handle.writeFile(JSON.stringify(state)); await handle.sync(); } finally { await handle.close(); }
    try { await rename(temporary, this.file); } catch (error) { await rm(temporary, { force: true }); throw error; }
  }
  private async load(): Promise<State | null> {
    let text: string;
    try { text = await readFile(this.file, 'utf8'); } catch (error) { if (errorCode(error) === 'ENOENT') return null; throw error; }
    try {
      const state = JSON.parse(text) as State;
      parkedFolder(this.root, state.active);
      if (state.switching) { parkedFolder(this.root, state.switching.from); parkedFolder(this.root, state.switching.to); }
      if (state.version !== 1 || !this.known(state.live)) throw new Error();
      return state;
    } catch { throw new LaunchError('The saved Claude Desktop state is not readable. Nothing was changed.'); }
  }
  // Only the two places Desktop is known to use on Windows are ever touched.
  private known(folder: unknown): boolean {
    if (typeof folder !== 'string') return false;
    const parts = path.relative(this.localAppData, folder).split(path.sep);
    return (parts.length === 2 && parts[0] === 'Claude-Data' && FAMILY.test(parts[1]))
      || (parts.length === 5 && parts[0] === 'Packages' && FAMILY.test(parts[1]) && parts.slice(2).join('/') === 'LocalCache/Roaming/Claude');
  }
  private async candidates(family: string): Promise<string[]> {
    const names = await readdir(path.join(this.localAppData, 'Claude-Data')).catch(() => [] as string[]);
    const all = [...names.filter(name => name.toLowerCase() === family.toLowerCase()).map(name => path.join(this.localAppData, 'Claude-Data', name)),
      path.join(this.localAppData, 'Packages', family, 'LocalCache', 'Roaming', 'Claude')];
    const found: string[] = [];
    for (const folder of all) if (await exists(folder)) found.push(folder);
    return found;
  }
  // While Desktop runs, Chromium keeps a "lockfile" in the folder it really uses.
  private async live(info: DesktopInfo, state: State | null): Promise<string> {
    if (info.processes.some(item => item.kind === 'app')) {
      const used: string[] = [];
      for (const folder of await this.candidates(info.family)) if (await locked(folder)) used.push(folder);
      if (used.length !== 1) throw new LaunchError('The folder Claude Desktop is using could not be identified. Nothing was changed.');
      if (state && path.relative(state.live, used[0])) throw new LaunchError('Claude Desktop now uses another data folder than before, probably after an update. Nothing was changed.');
      return used[0];
    }
    if (state && await exists(state.live)) return state.live;
    throw new LaunchError('Open Claude Desktop once and leave it open, then try again. The app needs to see which folder it uses.');
  }
  // Finishes or undoes a switch that was interrupted, for example by a power cut.
  private async recover(): Promise<State | null> {
    const state = await this.load();
    if (!state?.switching) return state;
    const { from, to, fresh } = state.switching;
    const settled: State = { version: 1, live: state.live, active: from };
    if (await exists(parkedFolder(this.root, from))) {
      if (!await exists(state.live)) await rename(parkedFolder(this.root, from), state.live);
      else if (fresh || !await exists(parkedFolder(this.root, to))) settled.active = to;
      else throw new LaunchError(`An earlier switch was interrupted and Claude Desktop was opened since. Nothing was changed. See ${this.guide}.`);
    }
    await this.save(settled);
    return settled;
  }
  get guide(): string { return path.join(this.root, 'SWITCH-BACK.txt'); }
  private async writeGuide(live: string): Promise<void> {
    const text = ['How to get your original Claude Desktop login back without ClaudeProfileManager', '',
      'Normal way: open ClaudeProfileManager, choose "Existing login", press "Put my original folder back".', '', 'By hand, in Windows Explorer:',
      '1. Quit Claude Desktop: right-click its icon next to the clock, then Quit. Also close ClaudeProfileManager.',
      `2. Check that this folder exists. It holds your original login:\r\n   ${parkedFolder(this.root, EXISTING_LOGIN)}`,
      '   If it does not exist, your original login is already in use. Stop here.',
      `3. If this folder exists, rename it by adding "-other" to its name:\r\n   ${live}`,
      `4. Move the folder "existing" from step 2 into:\r\n   ${path.dirname(live)}\r\n   and rename it to:\r\n   ${path.basename(live)}`,
      `5. Rename this file to "desktop-old.json", so that the app starts fresh:\r\n   ${this.file}`,
      '6. Start Claude Desktop.', '', 'Do not delete any of these folders: each one holds a login and its local data.', 'If Windows says a folder is in use, restart the computer and begin again at step 1, before opening Claude Desktop.', ''].join('\r\n');
    await mkdir(this.root, { recursive: true });
    const handle = await open(this.guide, 'w', 0o600);
    try { await handle.writeFile(text); await handle.sync(); } finally { await handle.close(); }
  }
  async view(accountIds: unknown): Promise<DesktopView> {
    const state = await this.load();
    const prepared: string[] = [];
    for (const id of Array.isArray(accountIds) ? accountIds.slice(0, 200) : []) if (id === (state?.active ?? EXISTING_LOGIN) || await exists(parkedFolder(this.root, id))) prepared.push(id);
    return { supported: true, active: state?.active ?? EXISTING_LOGIN, prepared };
  }
  // Starts Desktop with whatever login is in place. Refused only while its folder is away, when it would open empty.
  async open(start: () => Promise<unknown> = () => this.control.start()): Promise<void> {
    if (this.busy) throw new LaunchError('A switch is running. Claude Desktop opens when it is done.');
    const state = await this.load().catch(() => null);
    if (state?.switching && !await exists(state.live)) await this.recover();
    await start();
  }
  // For an account that got the wrong login: its set-aside folder is kept under another name and the setup starts over.
  async reset(accountId: string): Promise<void> {
    const parked = parkedFolder(this.root, accountId);
    if (accountId === EXISTING_LOGIN) throw new LaunchError('The original login cannot be set up again here.');
    if (this.busy) throw new LaunchError('A switch is already running.');
    this.busy = true; this.plan = null;
    try {
      const state = await this.recover();
      if (state?.active === accountId) throw new LaunchError('Claude Desktop uses this account now. Switch to another account first.');
      if (!await exists(parked)) throw new LaunchError('This account has no Claude Desktop folder yet.');
      await rename(parked, path.join(path.dirname(parked), `replaced-${randomUUID()}`));
    } finally { this.busy = false; }
  }
  async prepare(accountId: string): Promise<DesktopPlan> {
    const target = parkedFolder(this.root, accountId);
    if (this.busy) throw new LaunchError('A switch is already running.');
    this.plan = null;
    const state = await this.recover();
    if ((state?.active ?? EXISTING_LOGIN) === accountId) throw new LaunchError('Claude Desktop already opens with this account.');
    const info = await this.control.info();
    if (!info.installed || !FAMILY.test(info.family)) throw new LaunchError('Claude Desktop from the Microsoft Store or claude.ai was not found.');
    await this.live(info, state);
    const known = await exists(target);
    if (!known && accountId === EXISTING_LOGIN) throw new LaunchError(`The folder of your existing login was not found. Nothing was changed. See ${this.guide}.`);
    const value = { id: randomUUID(), accountId, version: info.version, firstUse: !known, running: info.processes.some(isDesktop), force: this.stuck, stopCowork: this.coworkHolds, processes: info.processes };
    this.plan = { value, expires: Date.now() + 5 * 60000 };
    return value;
  }
  async apply(planId: unknown): Promise<DesktopResult> {
    const plan = this.plan;
    if (this.busy) throw new LaunchError('A switch is already running.');
    if (!plan || plan.value.id !== planId || plan.expires < Date.now()) throw new LaunchError('This confirmation is out of date. Open it again.');
    this.plan = null; this.busy = true;
    try { return await this.run(plan.value); } finally { this.busy = false; }
  }
  private async run(plan: DesktopPlan): Promise<DesktopResult> {
    const state = await this.recover();
    const from = state?.active ?? EXISTING_LOGIN;
    if (from === plan.accountId) throw new LaunchError('Claude Desktop already opens with this account.');
    const info = await this.control.info();
    const live = await this.live(info, state);
    const approved = plan.processes.filter(item => item.kind === 'task').map(item => item.pid);
    if (info.processes.some(item => item.kind === 'task' && !approved.includes(item.pid)) || (!plan.running && info.processes.some(item => item.kind === 'app'))) throw new LaunchError('New Claude work has started in the meantime. Nothing was stopped. Open the switch again to see it.');
    // The way back is on disk before anything moves.
    await this.writeGuide(live);
    const wasRunning = info.processes.some(isDesktop);
    try {
      if (wasRunning) {
        await this.closeDesktop(live, approved, plan.force);
      }
      this.stuck = false;
      // Only when the confirmation listed it, because an earlier attempt found the folder locked.
      if (plan.stopCowork) await this.control.stopCowork();
      await this.control.closeHelpers();
      await this.swap(live, from, plan.accountId);
    } catch (error) {
      // After a half-finished switch Desktop must stay closed, or it would open without its data.
      if (wasRunning && !this.stuck && !(await this.load().catch(() => null))?.switching) await this.control.start().catch(() => undefined);
      throw error;
    }
    let restarted = true;
    try { await this.control.start(); } catch { restarted = false; }
    return { active: plan.accountId, firstUse: plan.firstUse, restarted };
  }
  // Something can start Desktop again right after it was closed, so it must stay gone for two checks in a row.
  // No folder moves before that. If it does not stay closed, the next confirmation offers to force it.
  private async closeDesktop(live: string, approved: number[], force: boolean): Promise<void> {
    let left: DesktopProcess[] = [], clear = 0;
    this.stuck = true;
    await this.control.close(approved, force);
    for (let i = 0; i < (force ? 16 : 8); i++) {
      left = (await this.control.info()).processes.filter(isDesktop);
      if (left.length) { clear = 0; await this.control.close(approved, force); }
      else if (await locked(live)) clear = 0;
      else if (++clear === 2) return;
      await wait(this.pace);
    }
    throw new LaunchError(`Claude Desktop is still running${left.length ? `: ${left.slice(0, 5).map(item => `${item.name} (process ${item.pid})`).join(', ')}` : ''}. No folder was moved and the account was not switched.`);
  }
  // Windows refuses to move a folder while any file in it is open. That is a safety net: the move happens whole or not at all.
  private async move(source: string, target: string): Promise<void> {
    for (let i = 0; ; i++) {
      try { await rename(source, target); return; }
      catch (error) { if (i >= 4 || !['EBUSY', 'EPERM', 'EACCES'].includes(errorCode(error) || '')) throw error; await this.control.closeHelpers().catch(() => undefined); await wait(this.pace); }
    }
  }
  private async lockedFolder(live: string): Promise<LaunchError> {
    const found = await this.control.holders(live).catch(() => ({ cowork: false, holders: [] }) as DesktopHolders);
    this.coworkHolds = found.cowork;
    const names = [...new Set(found.holders.map(item => `${item.name} (process ${item.pid})`))].slice(0, 5).join(', ');
    return new LaunchError(`Claude Desktop's folder is still in use${names ? ` by ${names}` : ''}. No folder was moved and the account was not switched. ${found.cowork ? 'Cowork\'s background service is running and may be the reason. Press Check again: the app then offers to stop it, and Windows asks for administrator permission.' : 'Close the program that uses it, or restart Windows and try again before opening Claude.'}`);
  }
  private async swap(live: string, from: string, to: string): Promise<void> {
    const away = parkedFolder(this.root, from), chosen = parkedFolder(this.root, to);
    if (await exists(away)) throw new LaunchError(`A set-aside folder for the current account already exists. Nothing was changed. See ${this.guide}.`);
    const fresh = !await exists(chosen);
    if (fresh && to === EXISTING_LOGIN) throw new LaunchError('The folder of your existing login was not found. Nothing was changed.');
    await mkdir(path.dirname(away), { recursive: true, mode: 0o700 });
    const before: State = { version: 1, live, active: from };
    await this.save({ ...before, switching: { from, to, fresh } });
    try { await this.move(live, away); }
    catch { await this.save(before); throw await this.lockedFolder(live); }
    let created = false;
    try {
      if (fresh) {
        await mkdir(live, { mode: 0o700 }); created = true;
        for (const item of await readdir(away, { withFileTypes: true })) if (item.isFile() && item.name.startsWith('.user-data')) await copyFile(path.join(away, item.name), path.join(live, item.name));
      } else await this.move(chosen, live);
    } catch {
      try {
        if (created) await rm(live, { recursive: true, force: true }); // Only the new folder this app made a moment ago.
        // Desktop itself made this one by starting again: keep it, out of the way.
        else if (await exists(live)) await this.move(live, path.join(path.dirname(away), `unexpected-${randomUUID()}`));
        await this.move(away, live); await this.save(before);
      } catch { throw new LaunchError(`The switch failed halfway. Do not start Claude Desktop yet. Follow ${this.guide}.`); }
      throw new LaunchError('The chosen account could not be put in place. The previous account is back.');
    }
    await this.save({ version: 1, live, active: to });
  }
}

export const validEmail = (value: unknown): value is string => typeof value === 'string' && value.length <= 200 && /^[^\s@"<>|&^%]+@[^\s@"<>|&^%]+\.[a-z0-9-]+$/i.test(value);
// Opens a second Claude Desktop in a folder of its own. The normal Desktop is neither closed nor changed.
// Without an e-mail it is the normal Desktop. A working folder starts a new Code session there.
export function openDesktopAs(email: unknown, folder = ''): Promise<{ first: boolean }> {
  if (!validEmail(email) && !(email === '' && folder)) return Promise.reject(new LaunchError('Enter the complete e-mail address of this account.'));
  return new Promise((resolve, reject) => {
    const shell = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    // The address goes through the environment, never through a command line.
    execFile(shell, ['-NoLogo', '-NoProfile', '-NonInteractive', '-File', path.join(__dirname, 'open-claude.ps1')], { env: { ...process.env, CPM_OPEN_EMAIL: email as string, CPM_OPEN_FOLDER: folder }, windowsHide: true, timeout: 45000, maxBuffer: 64 * 1024, encoding: 'utf8' },
      (error, stdout) => error ? reject(new LaunchError(error.code === 5 ? 'This Claude Desktop version did not use the separate folder. If a window opened, it is your normal Claude Desktop. Do not sign in with another account there.' : error.code === 7 ? 'The folder chosen for this account is not there. Connect its drive, or choose another folder.' : [8, 9, 10].includes(Number(error.code)) ? stdout.trim().slice(0, 300) : 'Claude Desktop could not be opened for this account. Nothing was changed.')) : resolve({ first: stdout.includes('FIRST:') }));
  });
}
export function windowsControl(): DesktopControl {
  const run = (mode: string, tasks: number[] = [], force = false, folder = '') => new Promise<string>((resolve, reject) => {
    const shell = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    const env = { ...childEnvironment(process.env, ''), CPM_DESKTOP_MODE: mode, CPM_DESKTOP_TASKS: tasks.join(','), CPM_DESKTOP_FORCE: force ? '1' : '', CPM_DESKTOP_FOLDER: folder } as NodeJS.ProcessEnv;
    delete env.CLAUDE_CONFIG_DIR;
    execFile(shell, ['-NoLogo', '-NoProfile', '-NonInteractive', '-File', path.join(__dirname, 'desktop-control.ps1')], { env, windowsHide: true, timeout: mode === 'stop-service' ? 150000 : 40000, maxBuffer: 1024 * 1024, encoding: 'utf8' },
      (error, stdout) => error ? reject(new LaunchError(error.code === 3 ? 'New Claude work has started in the meantime. Open the switch again to see it.' : error.code === 6 ? 'Cowork\'s background service was not stopped. No folder was moved and the account was not switched.' : error.code === 5 ? 'Windows did not allow this app to end Claude Desktop. It may be running as administrator. No folder was moved and the account was not switched.' : 'Windows could not check or control Claude Desktop. The account was not switched.')) : resolve(stdout));
  });
  return { holders: async folder => readHolders(await run('holders', [], false, folder)), stopCowork: async () => { await run('stop-service'); }, info: async () => readDesktopInfo(await run('info')), close: async (tasks, force) => { await run('close', tasks, force); }, closeHelpers: async () => { await run('helpers'); }, start: async () => { await run('start'); } };
}
export function readHolders(stdout: string): DesktopHolders {
  const data = JSON.parse(stdout.replace(/^\uFEFF/, ''));
  const plain = (value: unknown) => String(value ?? '').replace(/[^\w .()+-]/g, '?').slice(0, 80);
  return { cowork: data.cowork === true, holders: (Array.isArray(data.holders) ? data.holders : []).filter((item: { pid: unknown }) => Number.isInteger(item?.pid)).map((item: { pid: number; name: unknown; service: unknown }) => ({ pid: item.pid, name: plain(item.name), service: plain(item.service) })) };
}
export function readDesktopInfo(stdout: string): DesktopInfo {
  try {
    const data = JSON.parse(stdout.replace(/^\uFEFF/, ''));
    if (data.installed === false) return { installed: false, family: '', version: '', processes: [] };
    const processes = (data.processes as DesktopProcess[]).map(({ pid, name, started, kind }) => {
      if (!Number.isInteger(pid) || pid <= 4 || typeof name !== 'string' || !['app', 'task', 'helper', 'child'].includes(kind)) throw new Error();
      return { pid, name: name.replace(/[^\w .()+-]/g, '?').slice(0, 80), started: Number.isFinite(Date.parse(started)) ? started : 'unknown', kind };
    });
    if (data.installed !== true || !FAMILY.test(data.family)) throw new Error();
    return { installed: true, family: data.family, version: String(data.version).replace(/[^\d.]/g, '').slice(0, 30), processes };
  } catch { throw new LaunchError('Windows returned no readable Claude Desktop status. Nothing was changed.'); }
}
