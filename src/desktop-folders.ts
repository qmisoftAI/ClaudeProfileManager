import { createHash, randomUUID } from 'node:crypto';
import { lstat, mkdir, readdir, readFile, realpath, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { validEmail } from './desktop-switch';
import { LaunchError, usableFolder } from './launcher';

// Which data folder "Open Claude Desktop as this account" uses. Only the choice is stored, outside the repository and under
// a hash of the e-mail. Changing it points to another folder: nothing is moved, merged, opened or deleted.
// This file marks a folder the app gave to one account. It holds the hash of the e-mail, not the address.
export const folderMarker = '.claude-profile-manager';
export interface DesktopFolder { path: string; isDefault: boolean; notes: string[] }
interface Places { root: string; project: string; appData: string; localAppData: string; home: string; oneDrive?: string }

export function folderId(email: unknown): string {
  if (!validEmail(email)) throw new LaunchError('Enter the complete e-mail address of this account first.');
  return createHash('sha256').update(email.trim().toLowerCase(), 'utf8').digest('hex').slice(0, 16);
}
const within = (parent: string, child: string) => { const relative = path.relative(parent, child); return !relative || (relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative)); };
const present = async (target: string) => { try { await lstat(target); return true; } catch { return false; } };

export class DesktopFolders {
  constructor(private readonly places: Places) {}
  private get file() { return path.join(this.places.root, 'desktop-folders.json'); }
  private async load(): Promise<Record<string, string>> {
    let text: string;
    try { text = await readFile(this.file, 'utf8'); } catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return {}; throw error; }
    try { return Object.fromEntries(Object.entries(JSON.parse(text)).filter((item): item is [string, string] => /^[a-f0-9]{16}$/.test(item[0]) && typeof item[1] === 'string')); }
    catch { throw new LaunchError('The saved folder choices are not readable. Nothing was changed.'); }
  }
  private async save(choices: Record<string, string>): Promise<void> {
    await mkdir(this.places.root, { recursive: true });
    const temporary = `${this.file}.${randomUUID()}.tmp`;
    try { await writeFile(temporary, JSON.stringify(choices), { flag: 'wx', mode: 0o600 }); await rename(temporary, this.file); } catch (error) { await rm(temporary, { force: true }); throw error; }
  }
  private describe(folder: string, isDefault: boolean): DesktopFolder {
    const notes: string[] = [];
    if (/[\\/](OneDrive|Dropbox|Google ?Drive|iCloud ?Drive|Nextcloud)([^\\/]*)([\\/]|$)/i.test(folder) || (this.places.oneDrive && within(this.places.oneDrive, folder))) notes.push('This looks like a cloud-synced folder. It would upload the login and can damage it. Better choose another one.');
    if (!within(this.places.appData, folder)) notes.push('Cowork may not work in this window, because it is reported to need a folder under AppData\\Roaming.');
    return { path: folder, isDefault, notes };
  }
  async show(email: unknown): Promise<DesktopFolder> {
    const id = folderId(email), chosen = (await this.load())[id];
    return chosen ? this.describe(chosen, false) : this.describe(path.join(this.places.appData, `ClaudeAccount-${id}`), true);
  }
  // Desktop keeps a "lockfile" in the folder it uses for as long as it runs. Only its presence is looked at.
  private async runs(folders: string[]): Promise<boolean> { for (const folder of folders) if (await present(path.join(folder, 'lockfile'))) return true; return false; }
  private async packages(...rest: string[]): Promise<string[]> {
    const names = (await readdir(path.join(this.places.localAppData, 'Packages')).catch(() => [] as string[])).filter(name => /^Claude_[a-z0-9]{13}$/i.test(name));
    return names.map(name => path.join(this.places.localAppData, 'Packages', name, 'LocalCache', 'Roaming', ...rest));
  }
  // The folders of one account whose window is open. Without an e-mail: those of the normal Desktop.
  async inUse(email: unknown): Promise<string[]> {
    let places: string[];
    if (email === '') {
      const data = path.join(this.places.localAppData, 'Claude-Data');
      places = [...(await readdir(data).catch(() => [] as string[])).filter(name => /^Claude_[a-z0-9]{13}$/i.test(name)).map(name => path.join(data, name)), ...await this.packages('Claude')];
    } else {
      const folder = await this.show(email);
      places = [folder.path, ...(folder.isDefault ? await this.packages(`ClaudeAccount-${folderId(email)}`) : [])];
    }
    const used: string[] = [];
    for (const place of places) if (await this.runs([place])) used.push(place);
    return used;
  }
  async running(emails: unknown): Promise<{ normal: boolean; accounts: boolean[] }> {
    const accounts: boolean[] = [];
    for (const email of Array.isArray(emails) ? emails.slice(0, 200) : []) {
      if (!validEmail(email)) { accounts.push(false); continue; }
      accounts.push((await this.inUse(email)).length > 0);
    }
    return { normal: (await this.inUse('')).length > 0, accounts };
  }
  async reset(email: unknown): Promise<DesktopFolder> {
    const id = folderId(email), choices = await this.load(); delete choices[id]; await this.save(choices); return this.show(email);
  }
  async choose(email: unknown, picked: unknown): Promise<DesktopFolder> {
    const id = folderId(email), picks = await usableFolder(picked);
    const own = path.join(this.places.appData, `ClaudeAccount-${id}`);
    // Links are resolved first, so that every check below sees the real place.
    const folder = picks && await realpath(picks).then(usableFolder).catch(() => null);
    if (folder && !path.relative(own, folder)) return this.reset(email);
    if (!folder) throw new LaunchError('That folder cannot be used. Choose a normal folder on this computer, not a network folder or a link.');
    const { localAppData, home, project, root } = this.places;
    if (within(project, folder)) throw new LaunchError('Logins must never be stored in the project folder. Choose another folder.');
    for (let current = folder; ; current = path.dirname(current)) {
      if (await present(path.join(current, '.git'))) throw new LaunchError('This folder is inside a git repository. Logins must never be stored there. Choose another folder.');
      if (path.dirname(current) === current) break;
    }
    if ([path.join(localAppData, 'Claude-Data'), path.join(localAppData, 'Packages'), path.join(this.places.appData, 'Claude'), path.join(home, '.claude'), root].some(used => within(used, folder) || within(folder, used))) throw new LaunchError('This folder is used by Claude or by this app itself. Choose another folder.');
    const choices = await this.load();
    if (folder.split(/[\\/]/).some(part => /^ClaudeAccount-/i.test(part)) || Object.entries(choices).some(([other, used]) => other !== id && (within(used, folder) || within(folder, used)))) throw new LaunchError('Another account already uses this folder. Each account needs its own.');
    const marker = path.join(folder, folderMarker), names = await readdir(folder);
    if (names.length) {
      const owner = await lstat(marker).then(info => info.isFile() && info.size <= 64 ? readFile(marker, 'utf8') : '').catch(() => '');
      if (owner.trim() !== id) throw new LaunchError('This folder already contains other files. Choose an empty folder, or one you chose for this account before.');
    } else await writeFile(marker, id, { flag: 'wx', mode: 0o600 });
    await this.save({ ...choices, [id]: folder });
    return this.describe(folder, false);
  }
}
