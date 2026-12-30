import { clipboard, dialog, ipcMain, shell, type BrowserWindow, type IpcMainInvokeEvent } from 'electron';
import os from 'node:os';
import path from 'node:path';
import { AccountEmails } from './account-emails';
import { LoginLocator } from './login-locations';
import { DesktopFolders, folderId } from './desktop-folders';
import { DesktopSwitch, openDesktopAs, validEmail, windowsControl } from './desktop-switch';
import { checkExistingLogin, checkSignIn, EXISTING_LOGIN, LaunchError, loginFolder, signIn, startClaude, usableFolder } from './launcher';

// Expected problems return a message for the UI; anything else stays generic so that no path or account detail leaks.
type Outcome<T> = { ok: true; value: T } | { ok: false; message: string };
async function outcome<T>(work: () => Promise<T>, unexpected = 'Something went wrong. Your existing login was not changed.'): Promise<Outcome<T>> {
  try { return { ok: true, value: await work() }; }
  catch (error) { return { ok: false, message: error instanceof LaunchError ? error.message : unexpected }; }
}
export function registerDesktopHandlers(options: { root: string; project: string; window: () => BrowserWindow; trusted: (event: IpcMainInvokeEvent) => boolean; blocked: () => boolean }): void {
  const base = process.env.LOCALAPPDATA;
  const desktop = process.platform === 'win32' && base && path.isAbsolute(base) ? new DesktopSwitch(options.root, base, windowsControl()) : null;
  const available = () => { if (!desktop) throw new LaunchError('Opening Claude Desktop for an account is only available on Windows so far.'); return desktop; };
  const handle = (channel: string, work: (value: unknown) => Promise<unknown>) => ipcMain.handle(channel, (event, value: unknown) => {
    if (!options.trusted(event)) throw new Error('Untrusted sender');
    return outcome(() => work(value), 'Something went wrong. Check Claude Desktop before you try again.');
  });
  handle('desktop:view', async ids => desktop ? desktop.view(ids) : { supported: false, active: EXISTING_LOGIN, prepared: [] });
  // Only the way back is offered. The switch to other accounts was replaced by separate windows (ADR-022).
  handle('desktop:restore', async () => { if (options.blocked()) throw new LaunchError('Review the startup checks before moving Claude Desktop\'s folder.'); return available().prepare(EXISTING_LOGIN); });
  const folders = new DesktopFolders({ root: options.root, project: options.project, home: os.homedir(), appData: process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), localAppData: base || path.join(os.homedir(), 'AppData', 'Local'), oneDrive: process.env.OneDrive });
  ipcMain.handle('desktop:folder', (event, email: unknown, action: unknown) => {
    if (!options.trusted(event)) throw new Error('Untrusted sender');
    return outcome(async () => {
      if (action === 'show') return folders.show(email);
      if (action === 'default') return folders.reset(email);
      if (action !== 'choose') throw new LaunchError('Unknown action.');
      folderId(email);
      const picked = await dialog.showOpenDialog(options.window(), { title: 'Choose an empty folder for this account\'s Claude Desktop', properties: ['openDirectory', 'createDirectory', 'promptToCreate'] });
      return picked.canceled ? null : folders.choose(email, picked.filePaths[0]);
    });
  });
  const emails = new AccountEmails(options.root);
  const locator = new LoginLocator({ platform: process.platform, home: os.homedir(), root: options.root, env: process.env }, folders, emails);
  handle('locations:list', () => locator.list());
  handle('locations:open', async id => { if (await shell.openPath(await locator.resolve(id))) throw new LaunchError('The folder could not be opened.'); return true; });
  handle('locations:copy', async id => { clipboard.writeText(await locator.resolve(id)); return true; });
  handle('accounts:emails', () => emails.all());
  handle('accounts:set-email', async value => { const [id, email] = Array.isArray(value) ? value : []; return emails.set(id, email); });
  handle('desktop:running', async emails => desktop ? folders.running(emails) : null);
  handle('desktop:open-as', async email => { available(); return openDesktopAs(email); });
  // Opening Desktop moves nothing, so neither startup checks nor an unverified account may block it.
  handle('desktop:open', async () => { await available().open(); return true; });
  // The working folder always comes from the system's folder dialog; the renderer only suggests where it starts.
  handle('desktop:open-folder', async value => {
    const desktop = available(), [email, last] = Array.isArray(value) ? value : [];
    if (email !== '' && !validEmail(email)) throw new LaunchError('Enter the complete e-mail address of this account.');
    const start = await usableFolder(last);
    const picked = await dialog.showOpenDialog(options.window(), { title: 'Choose the working folder for Claude Desktop', properties: ['openDirectory'], ...(start ? { defaultPath: start } : {}) });
    if (picked.canceled) return null;
    const folder = await usableFolder(picked.filePaths[0]);
    if (!folder) throw new LaunchError('That folder cannot be used. Choose a normal folder on this computer.');
    let first = false;
    if (email) first = (await openDesktopAs(email, folder)).first; else await desktop.open(() => openDesktopAs('', folder));
    return { folder, first };
  });
  handle('desktop:copy-folder', async value => { const folder = await usableFolder(value); if (!folder) throw new LaunchError('This folder is no longer there.'); clipboard.writeText(folder); return true; });
  handle('desktop:apply', async plan => { if (options.blocked()) throw new LaunchError('Review the startup checks before moving Claude Desktop\'s folder.'); return available().apply(plan); });
}
export function registerAccountHandlers(options: { root: string; window: () => BrowserWindow; trusted: (event: IpcMainInvokeEvent) => boolean; blocked: () => boolean }): void {
  let busy = false;
  ipcMain.handle('accounts:start', (event, accountId: unknown, folder: unknown) => {
    if (!options.trusted(event)) throw new Error('Untrusted sender');
    return outcome(async () => {
      loginFolder(options.root, accountId);
      if (options.blocked()) throw new LaunchError('Review the startup checks before starting Claude.');
      if (busy) throw new LaunchError('Claude is already being started.');
      busy = true;
      try {
        let target = await usableFolder(folder);
        if (!target) {
          const picked = await dialog.showOpenDialog(options.window(), { title: 'Choose the folder to start Claude Code in', properties: ['openDirectory'] });
          if (picked.canceled) return null;
          target = await usableFolder(picked.filePaths[0]);
          if (!target) throw new LaunchError('That folder cannot be used. Choose a normal folder on this computer.');
        }
        return await startClaude(options.root, accountId as string, target);
      } finally { busy = false; }
    });
  });
  const signingIn = new Set<string>();
  ipcMain.handle('accounts:login', (event, accountId: unknown) => {
    if (!options.trusted(event)) throw new Error('Untrusted sender');
    return outcome(async () => {
      loginFolder(options.root, accountId);
      const id = accountId as string;
      if (options.blocked()) throw new LaunchError('Review the startup checks before signing in.');
      if (signingIn.has(id)) throw new LaunchError('The sign-in window for this account is already open.');
      signingIn.add(id);
      try { return await signIn(options.root, id); } finally { signingIn.delete(id); }
    });
  });
  ipcMain.handle('accounts:check', (event, accountId: unknown) => {
    if (!options.trusted(event)) throw new Error('Untrusted sender');
    return outcome(async () => { if (accountId === EXISTING_LOGIN) return checkExistingLogin(); loginFolder(options.root, accountId); return checkSignIn(options.root, accountId as string); });
  });
}
