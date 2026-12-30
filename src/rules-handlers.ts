import { ipcMain, type IpcMainInvokeEvent } from 'electron';
import { LaunchError } from './launcher';
import { applySync, lastSync, planSync, undoSync, type SyncPlan } from './rules-sync';

type Outcome<T> = { ok: true; value: T } | { ok: false; message: string };
// The main process keeps the plan. The renderer can only name entries of it, never send text or paths to write.
export function registerRulesHandlers(options: { root: string; trusted: (event: IpcMainInvokeEvent) => boolean }): void {
  let plan: SyncPlan | null = null, busy = false;
  const handle = <T>(channel: string, work: (...args: unknown[]) => Promise<T>, exclusive = true) => ipcMain.handle(channel, async (event, ...args: unknown[]): Promise<Outcome<T>> => {
    if (!options.trusted(event)) throw new Error('Untrusted sender');
    if (exclusive && busy) return { ok: false, message: 'Rules are already being read or written.' };
    if (exclusive) busy = true;
    try { return { ok: true, value: await work(...args) }; }
    catch (error) { return { ok: false, message: error instanceof LaunchError ? error.message : 'The rules could not be read or written.' }; }
    finally { if (exclusive) busy = false; }
  });
  handle('rules:preview', async (sourceId, targetId, kinds) => { plan = null; plan = await planSync(options.root, sourceId, targetId, kinds); return plan.preview; });
  handle('rules:apply', async (previewId, itemIds) => {
    const current = plan; plan = null;
    if (!current || current.preview.id !== previewId) throw new LaunchError('Press Preview again.');
    return applySync(current, itemIds);
  });
  handle('rules:last', targetId => lastSync(options.root, targetId), false);
  handle('rules:undo', targetId => { plan = null; return undoSync(options.root, targetId); });
}
