import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parkedFolder, validEmail } from './desktop-switch';
import { LaunchError } from './launcher';

// The e-mail address registers an account. It is kept only in the app's data folder, outside the repository, and
// never in logs or exports. No password, token or login is stored. tools/open-claude.ps1 reads the same file.
export type Emails = Record<string, string>;
export class AccountEmails {
  private queue: Promise<unknown> = Promise.resolve();
  constructor(private readonly root: string) {}
  private get file() { return path.join(this.root, 'account-emails.json'); }
  async all(): Promise<Emails> {
    let text: string;
    try { text = await readFile(this.file, 'utf8'); } catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return {}; throw error; }
    try {
      const stored = JSON.parse(text) as { version?: number; emails?: unknown };
      if (stored.version !== 1 || !stored.emails || typeof stored.emails !== 'object') throw new Error();
      return Object.fromEntries(Object.entries(stored.emails).filter((item): item is [string, string] => { try { parkedFolder(this.root, item[0]); return validEmail(item[1]); } catch { return false; } }));
    } catch { throw new LaunchError('The saved e-mail addresses are not readable. Nothing was changed.'); }
  }
  // An empty address removes the entry. Changes run one after another, so none is lost.
  set(accountId: unknown, email: unknown): Promise<Emails> {
    const work = this.queue.then(() => this.write(accountId, email));
    this.queue = work.catch(() => undefined);
    return work;
  }
  private async write(accountId: unknown, email: unknown): Promise<Emails> {
    parkedFolder(this.root, accountId); // Refuses anything but a known kind of account id.
    const id = accountId as string, emails = await this.all();
    if (email === '') delete emails[id];
    else {
      const address = typeof email === 'string' ? email.trim().toLowerCase() : '';
      if (!validEmail(address)) throw new LaunchError('Enter a complete e-mail address, for example name@example.com.');
      if (Object.entries(emails).some(([other, used]) => other !== id && used === address)) throw new LaunchError('Another account in this app already has this e-mail address.');
      emails[id] = address;
    }
    await mkdir(this.root, { recursive: true });
    const temporary = `${this.file}.${randomUUID()}.tmp`;
    try { await writeFile(temporary, JSON.stringify({ version: 1, emails }), { flag: 'wx', mode: 0o600 }); await rename(temporary, this.file); } catch (error) { await rm(temporary, { force: true }); throw error; }
    return emails;
  }
}
