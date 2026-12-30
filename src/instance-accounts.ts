import { execFile } from 'node:child_process';
import path from 'node:path';
import { helperEnvironment } from './diagnostics';
import type { LiveSnapshot } from './live-sessions';

// Finds the account a Claude Desktop window was opened for: the window keeps the lock file of its data folder open, and the
// app knows which registered account each folder belongs to. This says nothing about who is signed in there.
export interface AccountFolder { accountId: string; folder: string }
export interface LockOwner { file: number; pid: number; started: string }
export type FindOwners = (files: string[]) => Promise<LockOwner[]>;
export type LabelledSnapshot = Omit<LiveSnapshot, 'processes'> & { processes: (LiveSnapshot['processes'][number] & { accountId?: string })[] };

export class InstanceAccounts {
  private known = { key: '', labels: new Map<string, string>(), tries: 0 };
  constructor(private readonly folders: () => Promise<AccountFolder[]>, private readonly find: FindOwners) {}
  async label(snapshot: LiveSnapshot): Promise<LabelledSnapshot> {
    const claude = snapshot.processes.filter(item => item.role === 'claude');
    if (!snapshot.available || !claude.length) return snapshot;
    let labels = new Map<string, string>();
    try {
      const folders = await this.folders();
      // Windows is asked again only when a Claude process or a folder in use has changed.
      const key = JSON.stringify([claude.map(item => [item.pid, item.started]), folders]);
      const tries = key === this.known.key ? this.known.tries : 0;
      // A window that is just opening may not be found at first, so an incomplete answer is asked for again twice.
      if (tries === 0 || (tries < 3 && new Set(this.known.labels.values()).size < new Set(folders.map(item => item.accountId)).size)) {
        const owners = folders.length ? await this.find(folders.map(item => path.join(item.folder, 'lockfile'))) : [];
        for (const owner of owners) {
          const item = claude.find(item => item.pid === owner.pid && Math.abs(Date.parse(item.started) - Date.parse(owner.started)) < 2000);
          if (item && folders[owner.file]) labels.set(`${item.pid}:${item.started}`, folders[owner.file].accountId);
        }
        this.known = { key, labels, tries: tries + 1 };
      }
      labels = this.known.labels;
    } catch { labels = new Map(); /* The account stays unknown; the list itself still works. */ }
    return { ...snapshot, processes: snapshot.processes.map(item => { const accountId = labels.get(`${item.pid}:${item.started}`); return accountId ? { ...item, accountId } : item; }) };
  }
}
export function readOwners(stdout: string): LockOwner[] {
  const data = JSON.parse(stdout.replace(/^\uFEFF/, ''));
  return (Array.isArray(data.owners) ? data.owners : []).filter((item: LockOwner) => Number.isSafeInteger(item?.file) && Number.isSafeInteger(item.pid) && Number.isFinite(Date.parse(item.started)));
}
export const windowsOwners: FindOwners = files => new Promise((resolve, reject) => {
  const shell = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  execFile(shell, ['-NoLogo', '-NoProfile', '-NonInteractive', '-File', path.join(__dirname, 'desktop-owners.ps1')], { env: { ...helperEnvironment(process.env), CPM_OWNER_FILES: JSON.stringify(files) }, windowsHide: true, timeout: 20000, maxBuffer: 256 * 1024, encoding: 'utf8' },
    (error, stdout) => { try { if (error) throw error; resolve(readOwners(stdout)); } catch { reject(new Error('Window folders unavailable')); } });
});
