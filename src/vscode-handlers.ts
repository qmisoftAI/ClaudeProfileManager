import { dialog, ipcMain, type BrowserWindow, type IpcMainInvokeEvent } from 'electron';
import { AccountEmails } from './account-emails';
import { checkExistingLogin, checkSignIn, EXISTING_LOGIN, LaunchError, loginFolder, usableFolder, type SignInStatus } from './launcher';
import type { LocalModel } from './model-connection';
import { DEFAULT_ADDRESS, listModels, memoryWarnings, type OllamaList } from './ollama';
import { visible } from './rules-sync';
import { protectedFolders } from './settings-create';
import { accountProblem, codeLauncher, openInCode, type CodeLauncher } from './vscode-open';
import { applyProject, planProject, projectConnection, projectInfo, projectView, type ProjectPlan } from './vscode-project';

type Outcome<T> = { ok: true; value: T } | { ok: false; message: string };
interface Options { data: string; window: () => BrowserWindow; blocked: () => boolean; trusted: (event: IpcMainInvokeEvent) => boolean; code?: CodeLauncher; status?: (accountId: string) => Promise<SignInStatus> }
// The main process keeps the folder being set up, the model list and the texts. The renderer can only pick from what it was shown.
export function registerVscodeHandlers(options: Options): void {
  let folder: string | null = null, list: OllamaList | null = null, plan: ProjectPlan | null = null, last: Promise<unknown> = Promise.resolve();
  const emails = new AccountEmails(options.data), code = options.code ?? codeLauncher();
  const status = options.status ?? ((id: string) => id === EXISTING_LOGIN ? checkExistingLogin() : checkSignIn(options.data, id));
  const handle = <T>(channel: string, work: (...args: unknown[]) => Promise<T>) => ipcMain.handle(channel, (event, ...args: unknown[]): Promise<Outcome<T>> => {
    if (!options.trusted(event)) throw new Error('Untrusted sender');
    // One after the other, so that a quick second choice waits instead of failing.
    const next = last.then(async (): Promise<Outcome<T>> => {
      try {
        if (options.blocked()) throw new LaunchError('Review the startup checks first.');
        return { ok: true, value: await work(...args) };
      } catch (error) { return { ok: false, message: error instanceof LaunchError ? error.message : 'This project could not be read or changed.' }; }
    });
    last = next; return next;
  });
  // Remembered folders come from the app's own list. Each use repeats all checks, and only fixed file names are ever written there.
  const project = async (value: unknown): Promise<string> => {
    const usable = await usableFolder(value);
    if (!usable) throw new LaunchError('This folder is not there or cannot be used. Choose a normal folder on this computer that is not a link.');
    await planProject(usable, protectedFolders(options.data), null); // Refuses folders that are not projects.
    return usable;
  };
  const info = async (target: string) => { const { folder: _folder, ...rest } = await projectInfo(target); return { ...rest, folder: target, shown: visible(target), address: DEFAULT_ADDRESS }; };
  const chosen = (): string => { if (!folder) throw new LaunchError('Choose a project first.'); return folder; };
  handle('vscode:pick', async () => {
    const selected = await dialog.showOpenDialog(options.window(), { title: 'Choose the project folder', properties: ['openDirectory'] });
    return selected.canceled || !selected.filePaths[0] ? null : info(await project(selected.filePaths[0]));
  });
  handle('vscode:view', async (value, setup) => {
    const target = await project(value);
    if (setup === true) { folder = target; list = null; plan = null; }
    return info(target);
  });
  handle('vscode:models', async address => { chosen(); plan = null; list = null; return list = await listModels(address); });
  handle('vscode:plan', async (name, context) => {
    plan = null; let model: LocalModel | null = null, warnings: string[] = [];
    if (name !== null) {
      const picked = list?.models.find(item => item.name === name && !item.problem);
      if (!list || !picked || !picked.contexts.includes(context as number)) throw new LaunchError('List the models again and choose one.');
      model = { address: list.address, model: picked.name, context: context as number }; warnings = memoryWarnings(list, picked);
    }
    plan = await planProject(chosen(), protectedFolders(options.data), model);
    return { ...projectView(plan), warnings };
  });
  handle('vscode:apply', async (id, files) => {
    const current = plan; plan = null;
    if (!current || current.id !== id) throw new LaunchError('Open the setup again.');
    return applyProject(current, files, protectedFolders(options.data));
  });
  // Opens at once if the account matches. Otherwise it only reports the problem, and the user decides.
  handle('vscode:open', async (value, accountId, accepted) => {
    const target = await project(value), id = accountId as string;
    const login = accountId === EXISTING_LOGIN ? null : loginFolder(options.data, accountId);
    // With a local model no Claude login is used, so there is nothing to compare.
    if (accepted !== true && (await projectConnection(target)).kind !== 'local') {
      const problem = accountProblem(await status(id).catch(() => null), (await emails.all())[id]);
      if (problem) return { opened: false, problem };
    }
    await openInCode(target, login, code);
    return { opened: true, problem: '' };
  });
}
