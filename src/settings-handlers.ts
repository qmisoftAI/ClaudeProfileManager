import { dialog, ipcMain, type BrowserWindow, type IpcMainInvokeEvent } from 'electron';
import { LaunchError } from './launcher';
import { createSettings, planSettings, planView, protectedFolders, type CreatePlan } from './settings-create';
import { inspectProjectSettings } from './settings-preview';

type Outcome<T> = { ok: true; value: T } | { ok: false; message: string };
// The main process keeps the chosen folder and the content. The renderer can only name files of the plan it was shown.
export function registerSettingsHandlers(options: { data: string; window: () => BrowserWindow; blocked: () => boolean; trusted: (event: IpcMainInvokeEvent) => boolean }): void {
  let folder: string | null = null, plan: CreatePlan | null = null, busy = false;
  const check = (event: IpcMainInvokeEvent) => {
    if (!options.trusted(event)) throw new Error('Untrusted sender');
    if (options.blocked()) throw new Error('Readiness checks require review or an explicit override.');
  };
  const handle = <T>(channel: string, work: (...args: unknown[]) => Promise<T>) => ipcMain.handle(channel, async (event, ...args: unknown[]): Promise<Outcome<T>> => {
    check(event);
    if (busy) return { ok: false, message: 'The project settings are already being read or written.' };
    busy = true;
    try { return { ok: true, value: await work(...args) }; }
    catch (error) { return { ok: false, message: error instanceof LaunchError ? error.message : 'The project settings could not be read or written.' }; }
    finally { busy = false; }
  });
  ipcMain.handle('settings:choose', async event => {
    check(event);
    if (busy) return null;
    busy = true;
    try {
      const selected = await dialog.showOpenDialog(options.window(), { title: 'Choose a project folder to check its Claude settings', properties: ['openDirectory'] });
      if (selected.canceled || !selected.filePaths[0]) return null;
      const preview = await inspectProjectSettings(selected.filePaths[0]);
      folder = selected.filePaths[0]; plan = null; return preview;
    } finally { busy = false; }
  });
  handle('settings:plan', async () => {
    plan = null; if (!folder) throw new LaunchError('Choose a project folder first.');
    plan = await planSettings(folder, protectedFolders(options.data)); return planView(plan);
  });
  handle('settings:create', async (id, files) => {
    const current = plan; plan = null;
    if (!current || current.id !== id) throw new LaunchError('Open the preview again.');
    const result = await createSettings(current, files, protectedFolders(options.data));
    return { ...result, preview: await inspectProjectSettings(current.folder) };
  });
}
