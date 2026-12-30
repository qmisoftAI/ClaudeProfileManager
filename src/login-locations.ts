import { randomUUID } from 'node:crypto';
import { lstat, readdir } from 'node:fs/promises';
import path from 'node:path';
import type { AccountEmails } from './account-emails';
import { folderId, type DesktopFolders } from './desktop-folders';
import { EXISTING_LOGIN, LaunchError } from './launcher';

// Lists the folders on this computer that hold a Claude login. Only names and dates are looked at; no file is opened.
// The renderer gets an id for each entry and can ask for nothing but these entries.
export interface LoginLocation { id: string; accountId: string | null; product: 'desktop' | 'code'; note: string; path: string; files: { name: string; modified: string }[] }
export interface LoginLocations { platform: string; incomplete: boolean; entries: LoginLocation[] }
interface Places { platform: string; home: string; root: string; env: Record<string, string | undefined> }
// config.json holds Desktop's encrypted login, Local State its key on Windows, Cookies the web login.
const DESKTOP_FILES = ['config.json', 'Local State', 'Network/Cookies', 'Cookies'];
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const FAMILY = /^Claude_[a-z0-9]{13}$/i;
const names = (folder: string) => readdir(folder).catch(() => [] as string[]);

export class LoginLocator {
  private known = new Map<string, string>();
  constructor(private readonly places: Places, private readonly folders: DesktopFolders, private readonly emails: AccountEmails) {}
  private async folder(target: string): Promise<boolean> { try { return (await lstat(target)).isDirectory(); } catch { return false; } }
  async list(): Promise<LoginLocations> {
    const { platform, home, root, env } = this.places, entries: LoginLocation[] = [], known = new Map<string, string>(), seen = new Set<string>();
    const add = async (product: 'desktop' | 'code', accountId: string | null, folder: string, note = '') => {
      const key = platform === 'win32' ? folder.toLowerCase() : folder;
      if (seen.has(key) || !path.isAbsolute(folder) || !await this.folder(folder)) return;
      const files: LoginLocation['files'] = [];
      for (const name of product === 'code' ? ['.credentials.json'] : DESKTOP_FILES) {
        try { const info = await lstat(path.join(folder, name)); if (info.isFile()) files.push({ name, modified: info.mtime.toISOString() }); } catch { /* Not there. */ }
      }
      if (!files.length) return;
      seen.add(key); const id = randomUUID(); known.set(id, folder); entries.push({ id, accountId, product, note, path: folder, files });
    };
    // Damaged settings of this app must not hide the folders; only the account they belong to stays unknown.
    let incomplete = false;
    if (platform === 'win32') {
      const local = env.LOCALAPPDATA || path.join(home, 'AppData', 'Local'), roaming = env.APPDATA || path.join(home, 'AppData', 'Roaming');
      const current = (await names(path.join(local, 'Claude-Data'))).filter(name => FAMILY.test(name)).map(name => path.join(local, 'Claude-Data', name));
      const packaged = (await names(path.join(local, 'Packages'))).filter(name => FAMILY.test(name)).map(name => path.join(local, 'Packages', name, 'LocalCache', 'Roaming'));
      for (const folder of current) await add('desktop', EXISTING_LOGIN, folder, 'Your normal Claude Desktop');
      const older = entries.length ? 'Older folder of the normal Claude Desktop, probably no longer used' : 'Your normal Claude Desktop';
      for (const folder of [...packaged.map(base => path.join(base, 'Claude')), path.join(roaming, 'Claude')]) await add('desktop', EXISTING_LOGIN, folder, older);
      const owners = new Map<string, string>();
      for (const [accountId, email] of Object.entries(await this.emails.all().catch(() => { incomplete = true; return {} as Record<string, string>; }))) {
        if (accountId === EXISTING_LOGIN) continue;
        owners.set(`claudeaccount-${folderId(email)}`, accountId);
        const shown = await this.folders.show(email).catch(() => { incomplete = true; return null; });
        if (shown) await add('desktop', accountId, shown.path, 'Own Claude Desktop window');
      }
      for (const base of [roaming, ...packaged]) for (const name of await names(base)) if (/^ClaudeAccount-[a-f0-9]{16}$/i.test(name)) {
        const owner = owners.get(name.toLowerCase()) ?? null;
        await add('desktop', owner, path.join(base, name), owner ? 'Own Claude Desktop window' : 'Desktop window of an e-mail address that is not in your list');
      }
      for (const name of await names(path.join(root, 'desktop'))) await add('desktop', name === 'existing' ? EXISTING_LOGIN : UUID.test(name) ? `account:${name}` : null, path.join(root, 'desktop', name), name === 'existing' ? 'Original Desktop folder, set aside by the earlier account switch' : 'Kept from the earlier account switch');
    } else if (platform === 'darwin') await add('desktop', EXISTING_LOGIN, path.join(home, 'Library', 'Application Support', 'Claude'), 'Your normal Claude Desktop');
    else {
      const config = env.XDG_CONFIG_HOME && path.isAbsolute(env.XDG_CONFIG_HOME) ? env.XDG_CONFIG_HOME : path.join(home, '.config');
      await add('desktop', EXISTING_LOGIN, path.join(config, 'Claude'), 'Your normal Claude Desktop');
    }
    if (env.CLAUDE_CONFIG_DIR) await add('code', EXISTING_LOGIN, env.CLAUDE_CONFIG_DIR, 'Claude Code, from CLAUDE_CONFIG_DIR');
    await add('code', EXISTING_LOGIN, path.join(home, '.claude'), 'Your usual Claude Code login');
    for (const name of await names(path.join(root, 'profiles'))) if (UUID.test(name)) await add('code', `account:${name}`, path.join(root, 'profiles', name, 'code'), 'Claude Code started from this app');
    this.known = known;
    return { platform, incomplete, entries };
  }
  // Checked again right before use: still a real folder, and never anything that was not listed.
  async resolve(id: unknown): Promise<string> {
    const folder = typeof id === 'string' ? this.known.get(id) : undefined;
    if (!folder || !await this.folder(folder)) throw new LaunchError('This folder is no longer there. Open the list again.');
    return folder;
  }
}
