import type { ProcessInfo } from './model';

export type ProcessRole = 'claude' | 'subprocess' | 'context';
export interface ObservedProcess extends ProcessInfo { role: ProcessRole }
export const isClaudeProcess = (name: string): boolean => /^claude(?:\.exe|[-. ][a-z0-9._ ()-]+)?$/i.test(name);

// Select only Claude, its descendants and immediate parent context from one OS snapshot.
export function relevantProcesses(all: ProcessInfo[]): ObservedProcess[] {
  const valid = all.filter(p => Number.isSafeInteger(p.pid) && p.pid > 0);
  const byId = new Map(valid.map(p => [p.pid, p]));
  const children = new Map<number, ProcessInfo[]>();
  for (const p of valid) children.set(p.parentPid, [...(children.get(p.parentPid) || []), p]);
  const roles = new Map<number, ProcessRole>();
  const queue = valid.filter(p => isClaudeProcess(p.name));
  for (const p of queue) roles.set(p.pid, 'claude');
  for (let index = 0; index < queue.length; index++) {
    for (const child of children.get(queue[index].pid) || []) {
      if (roles.has(child.pid)) continue;
      roles.set(child.pid, isClaudeProcess(child.name) ? 'claude' : 'subprocess'); queue.push(child);
    }
  }
  for (const p of queue) {
    if (roles.get(p.pid) === 'claude' && byId.has(p.parentPid) && !roles.has(p.parentPid)) roles.set(p.parentPid, 'context');
  }
  return valid.filter(p => roles.has(p.pid)).map(p => ({ pid: p.pid, parentPid: p.parentPid, name: p.name, started: p.started, role: roles.get(p.pid)! }));
}
