import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { helperEnvironment } from './diagnostics';
import { LaunchError } from './launcher';
import type { LiveSnapshot } from './live-sessions';
import type { ProcessRole } from './process-tree';

// Ends one process the user selected and confirmed. The interface can only name a row of the list this app last observed.
// Windows checks the ID, start time, program and origin again immediately before the end; see tools/end-process.ps1.
export type EndKind = 'desktop' | 'desktop-part' | 'code' | 'other' | 'unknown';
export interface EndTarget { pid: number; started: string; name: string; path: string }
export interface EndDetails { name: string; path: string; kind: EndKind; children: string[] }
export interface EndControl { inspect(pid: number, started: string): Promise<EndDetails>; end(target: EndTarget): Promise<void> }
export interface EndPlan { id: string; rowId: string; name: string; pid: number; started: string; kind: EndKind; losses: string[] }

const KINDS: EndKind[] = ['desktop', 'desktop-part', 'code', 'other', 'unknown'];
const LOSS: Record<EndKind, string> = {
  desktop: 'This Claude Desktop window closes at once, with every task running in it, including Cowork and Claude Code work. Text you have not sent is lost.',
  'desktop-part': 'This is one part of a Claude Desktop window. The window may go blank or close, and work in it can be lost.',
  code: 'This Claude Code session ends at once. Its current task stops halfway. Files it has already changed stay changed.',
  other: 'This is not Claude itself, but a program started from it, for example a tool or an app you opened. Unsaved work in it is lost.',
  unknown: 'The app cannot tell whether this is a Claude Desktop window or a Claude Code session. Its running work stops and unsaved work is lost.'
};
const plainName = (value: string) => value.replace(/[^\p{L}\p{N} .()_+-]/gu, '?').slice(0, 80);
export function describeLosses(kind: EndKind, children: string[]): string[] {
  if (!children.length) return [LOSS[kind]];
  const counts = new Map<string, number>();
  for (const name of children.map(plainName)) counts.set(name, (counts.get(name) || 0) + 1);
  const names = [...counts].slice(0, 5).map(([name, count]) => count > 1 ? `${name} (${count})` : name).join(', ');
  return [LOSS[kind], `${children.length} ${children.length === 1 ? 'process' : 'processes'} started by it may stop too or keep running: ${names}${counts.size > 5 ? ' and others' : ''}.`];
}

export class ProcessEnder {
  private rows = new Map<string, { pid: number; started: string; role: ProcessRole }>();
  private plan: { value: EndPlan; target: EndTarget; expires: number } | null = null;
  private busy = false;
  constructor(private readonly control: EndControl | null, private readonly own: () => number[], private readonly now: () => number = Date.now) {}
  // The list the interface shows. A failed observation keeps the earlier list, as the interface does.
  remember(snapshot: LiveSnapshot): void {
    if (snapshot.available) this.rows = new Map(snapshot.processes.map(item => [`process:${item.pid}:${item.started}`, { pid: item.pid, started: item.started, role: item.role }]));
  }
  async prepare(rowId: unknown): Promise<EndPlan> {
    this.plan = null;
    if (!this.control) throw new LaunchError('Ending a process is only available on Windows so far.');
    const row = typeof rowId === 'string' ? this.rows.get(rowId) : undefined;
    if (!row) throw new LaunchError('This process is no longer in the list. Refresh the list and select it again.');
    if (row.role === 'context') throw new LaunchError('This program only started Claude. It is not part of Claude, so this app does not end it.');
    if (!Number.isFinite(Date.parse(row.started))) throw new LaunchError('Windows did not report when this process started, so it cannot be identified safely. Nothing was ended.');
    if (row.pid <= 4 || this.own().includes(row.pid)) throw new LaunchError('This app does not end this process.');
    const details = await this.control.inspect(row.pid, row.started);
    const value: EndPlan = { id: randomUUID(), rowId: rowId as string, name: plainName(details.name), pid: row.pid, started: row.started, kind: details.kind, losses: describeLosses(details.kind, details.children) };
    this.plan = { value, target: { pid: row.pid, started: row.started, name: details.name, path: details.path }, expires: this.now() + 2 * 60000 };
    return value;
  }
  // Each confirmation works once.
  async confirm(planId: unknown): Promise<true> {
    if (this.busy) throw new LaunchError('A process is already being ended.');
    const plan = this.plan;
    if (!this.control || !plan || plan.value.id !== planId || plan.expires < this.now()) throw new LaunchError('This confirmation is out of date. Nothing was ended. Select the process again.');
    this.plan = null; this.busy = true;
    try { await this.control.end(plan.target); return true; } finally { this.busy = false; }
  }
}

const MESSAGES: Record<number, string> = {
  3: 'This process has already ended.',
  4: 'This process changed or is no longer part of Claude. Nothing was ended. Refresh the list and select it again.',
  5: 'Windows did not allow this app to end the process. It may be running as administrator. Use Task Manager instead.',
  6: 'Windows has not ended the process yet. Refresh the list to see if it is gone, or use Task Manager.',
  7: 'This app does not end this process.'
};
export function readEndDetails(stdout: string): EndDetails {
  try {
    const data = JSON.parse(stdout.replace(/^\uFEFF/, ''));
    if (typeof data.name !== 'string' || !data.name || typeof data.path !== 'string' || !KINDS.includes(data.kind)) throw new Error();
    return { name: data.name, path: data.path, kind: data.kind, children: (Array.isArray(data.children) ? data.children : []).filter((name: unknown) => typeof name === 'string') };
  } catch { throw new LaunchError('Windows returned no readable process details. Nothing was ended.'); }
}
export function windowsEndControl(own: () => number[]): EndControl {
  const run = (mode: string, target: { pid: number; started: string; name?: string; path?: string }) => new Promise<string>((resolve, reject) => {
    const shell = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    const env = { ...helperEnvironment(process.env), CPM_END_MODE: mode, CPM_END_PID: String(target.pid), CPM_END_STARTED: target.started, CPM_END_NAME: target.name || '', CPM_END_PATH: target.path || '', CPM_END_SELF: own().join(',') };
    execFile(shell, ['-NoLogo', '-NoProfile', '-NonInteractive', '-File', path.join(__dirname, 'end-process.ps1')], { env, windowsHide: true, timeout: 30000, maxBuffer: 1024 * 1024, encoding: 'utf8' },
      (error, stdout) => error ? reject(new LaunchError(MESSAGES[Number(error.code)] || (mode === 'end' ? 'Windows could not confirm that the process ended. Refresh the list to see if it is gone.' : 'Windows could not check this process. Nothing was ended.'))) : resolve(stdout));
  });
  return { inspect: async (pid, started) => readEndDetails(await run('inspect', { pid, started })), end: async target => { await run('end', target); } };
}
