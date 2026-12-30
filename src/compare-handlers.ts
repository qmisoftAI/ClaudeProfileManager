import { dialog, ipcMain, type BrowserWindow, type IpcMainInvokeEvent } from 'electron';
import { LaunchError } from './launcher';
import { buildResults, lastMerge, openComparison, openProject, saveMerge, undoMerge, type Built, type Comparison, type Project } from './rules-compare';

type Outcome<T> = { ok: true; value: T } | { ok: false; message: string };
// The main process keeps the folder and both texts. The renderer names listed files and choices, never text or paths to write.
export function registerCompareHandlers(options: { root: string; window: () => BrowserWindow; trusted: (event: IpcMainInvokeEvent) => boolean }): void {
  let project: Project | null = null, comparison: Comparison | null = null, built: Built | null = null, busy = false;
  const handle = <T>(channel: string, work: (...args: unknown[]) => Promise<T>, exclusive = true) => ipcMain.handle(channel, async (event, ...args: unknown[]): Promise<Outcome<T>> => {
    if (!options.trusted(event)) throw new Error('Untrusted sender');
    if (exclusive && busy) return { ok: false, message: 'The rule files are already being read or written.' };
    if (exclusive) busy = true;
    try { return { ok: true, value: await work(...args) }; }
    catch (error) { return { ok: false, message: error instanceof LaunchError ? error.message : 'The rule files could not be read or written.' }; }
    finally { if (exclusive) busy = false; }
  });
  const current = (id: unknown): Comparison => { if (!comparison || comparison.id !== id) throw new LaunchError('Compare the files again.'); return comparison; };
  handle('compare:project', async () => {
    const picked = await dialog.showOpenDialog(options.window(), { title: 'Choose the project whose rules you want to compare', properties: ['openDirectory'] });
    if (picked.canceled) return null;
    const next = await openProject(options.root, picked.filePaths[0]); project = next; comparison = built = null;
    return { folder: next.folder, git: next.git, left: next.left, right: next.right, notices: next.notices };
  });
  handle('compare:open', async (left, right) => {
    if (!project) throw new LaunchError('Choose a project first.');
    const opened = await openComparison(project, left, right); comparison = opened.comparison; built = null;
    return { id: comparison.id, entries: opened.entries };
  });
  handle('compare:result', async (id, choices) => { const compared = current(id); built = null; built = buildResults(compared, choices); return { id: built.id, views: built.views }; }, false);
  // Only the result shown last can be saved; the choices are not sent again.
  handle('compare:save', async (resultId, sides, consent) => {
    const result = built; if (!result || result.id !== resultId) throw new LaunchError('The result changed. Go back and review it again.');
    const saved = await saveMerge(options.root, result, sides, consent); comparison = built = null; return saved;
  });
  handle('compare:last', () => lastMerge(options.root), false);
  handle('compare:undo', () => { comparison = built = null; return undoMerge(options.root); });
}
