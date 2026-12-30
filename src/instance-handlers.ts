import { app, ipcMain, type IpcMainInvokeEvent } from 'electron';
import os from 'node:os';
import path from 'node:path';
import { AccountEmails } from './account-emails';
import { DesktopFolders } from './desktop-folders';
import { DesktopSwitch, windowsControl } from './desktop-switch';
import { InstanceAccounts, windowsOwners, type AccountFolder } from './instance-accounts';
import { EXISTING_LOGIN, LaunchError } from './launcher';
import { liveSnapshot } from './live-sessions';
import type { Report } from './model';
import { ProcessEnder, windowsEndControl } from './process-end';

// The process list: which account a window belongs to, and ending one selected process.
export function registerInstanceHandlers(options: { root: string; project: string; report: () => Promise<Report>; trusted: (event: IpcMainInvokeEvent) => boolean }): void {
  const windows = process.platform === 'win32', local = process.env.LOCALAPPDATA;
  const own = () => [process.pid, ...app.getAppMetrics().map(item => item.pid)];
  const ender = new ProcessEnder(windows ? windowsEndControl(own) : null, own);
  let accounts: InstanceAccounts | null = null;
  if (windows && local && path.isAbsolute(local)) {
    const folders = new DesktopFolders({ root: options.root, project: options.project, home: os.homedir(), appData: process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), localAppData: local, oneDrive: process.env.OneDrive });
    const emails = new AccountEmails(options.root), desktop = new DesktopSwitch(options.root, local, windowsControl());
    accounts = new InstanceAccounts(async () => {
      const found: AccountFolder[] = [];
      // After an earlier account switch the normal window may still use another account's folder.
      const normal = await desktop.view([]).then(view => view.active).catch(() => null);
      if (normal) for (const folder of await folders.inUse('')) found.push({ accountId: normal, folder });
      for (const [accountId, email] of Object.entries(await emails.all().catch(() => ({})))) if (accountId !== EXISTING_LOGIN) for (const folder of await folders.inUse(email).catch(() => [])) found.push({ accountId, folder });
      return found;
    }, windowsOwners);
  }
  ipcMain.handle('sessions:observe', async event => {
    if (!options.trusted(event)) throw new Error('Untrusted sender');
    const snapshot = liveSnapshot(await options.report());
    ender.remember(snapshot);
    return accounts ? accounts.label(snapshot) : snapshot;
  });
  const handle = (channel: string, work: (value: unknown) => Promise<unknown>) => ipcMain.handle(channel, async (event, value: unknown) => {
    if (!options.trusted(event)) throw new Error('Untrusted sender');
    try { return { ok: true, value: await work(value) }; }
    catch (error) { return { ok: false, message: error instanceof LaunchError ? error.message : 'Something went wrong. Refresh the list to see what is running.' }; }
  });
  handle('process:prepare-end', rowId => ender.prepare(rowId));
  handle('process:end', planId => ender.confirm(planId));
}
