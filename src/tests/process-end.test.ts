import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { InstanceAccounts, readOwners, type AccountFolder, type LockOwner } from '../instance-accounts';
import type { LiveSnapshot } from '../live-sessions';
import { describeLosses, ProcessEnder, readEndDetails, type EndControl, type EndTarget } from '../process-end';
import SessionState = require('../ui/session-state');

const started = '2026-12-30T09:00:00.1234560Z';
const snapshot = (over: Partial<LiveSnapshot> = {}): LiveSnapshot => ({ observedAt: '2026-12-30T10:00:00Z', available: true, processes: [
  { pid: 10, parentPid: 1, name: 'explorer.exe', started: '2026-12-30T08:00:00Z', role: 'context' },
  { pid: 11, parentPid: 10, name: 'claude.exe', started, role: 'claude' },
  { pid: 12, parentPid: 11, name: 'node.exe', started: '2026-12-30T09:01:00Z', role: 'subprocess' },
  { pid: 13, parentPid: 11, name: 'claude.exe', started: 'unknown', role: 'claude' }
], ...over });
function setup() {
  const ended: EndTarget[] = []; let clock = 0;
  const control: EndControl = { inspect: async () => ({ name: 'claude.exe', path: 'C:\\Synthetic\\claude.exe', kind: 'code', children: ['node.exe'] }), end: async target => { ended.push(target); } };
  const ender = new ProcessEnder(control, () => [12], () => clock); ender.remember(snapshot());
  return { ender, ended, wait: (ms: number) => { clock += ms; } };
}
const row = `process:11:${started}`;

test('ending needs a listed row and a confirmation that works once', async () => {
  const { ender, ended } = setup();
  const plan = await ender.prepare(row);
  assert.deepEqual(ended, []); assert.equal(plan.pid, 11); assert.equal('path' in plan, false);
  await assert.rejects(ender.confirm('other'), /out of date/);
  assert.equal(await ender.confirm(plan.id), true);
  assert.deepEqual(ended, [{ pid: 11, started, name: 'claude.exe', path: 'C:\\Synthetic\\claude.exe' }]);
  await assert.rejects(ender.confirm(plan.id), /out of date/); assert.equal(ended.length, 1);
});
test('free process IDs, parents, unknown start times and the app itself are refused', async () => {
  const { ender, ended } = setup();
  for (const id of [11, '11', 'process:11:2026-12-30T09:00:01Z', 'process:999:unknown', null]) await assert.rejects(ender.prepare(id), /no longer in the list/);
  await assert.rejects(ender.prepare('process:10:2026-12-30T08:00:00Z'), /only started Claude/);
  await assert.rejects(ender.prepare('process:13:unknown'), /did not report when/);
  await assert.rejects(ender.prepare('process:12:2026-12-30T09:01:00Z'), /does not end this process/);
  await assert.rejects(new ProcessEnder(null, () => []).prepare(row), /only available on Windows/);
  assert.deepEqual(ended, []);
});
test('a confirmation expires, and only a successful observation replaces the list', async () => {
  const { ender, ended, wait } = setup();
  const plan = await ender.prepare(row); wait(2 * 60000 + 1);
  await assert.rejects(ender.confirm(plan.id), /out of date/);
  ender.remember(snapshot({ available: false, processes: [] })); await ender.prepare(row);
  ender.remember(snapshot({ processes: [] })); await assert.rejects(ender.prepare(row), /no longer in the list/);
  assert.deepEqual(ended, []);
});
test('losses name the kind of process and what it started', () => {
  assert.match(describeLosses('desktop', [])[0], /window closes at once/);
  assert.match(describeLosses('code', ['node.exe', 'node.exe', 'git\u202Eexe'])[1], /^3 processes .*node\.exe \(2\), git\?exe\.$/);
  assert.throws(() => readEndDetails('{"name":"claude.exe","path":"","kind":"else"}'), /no readable/);
});
test('the end script checks identity before the end and touches nothing else', async () => {
  const source = await readFile(path.join(process.cwd(), 'tools/end-process.ps1'), 'utf8');
  assert.doesNotMatch(source, /CommandLine|Stop-Process|taskkill|Get-Content|Remove-Item|Set-Item|Invoke-Expression|Start-Process|RunAs/i);
  assert.equal((source.match(/\.Kill\(/g) || []).length, 1);
  for (const check of ['CPM_END_STARTED', 'CPM_END_NAME', 'CPM_END_PATH', 'SessionId', 'StartTime']) assert.ok(source.lastIndexOf(check) < source.indexOf('.Kill(') && source.includes(check), check);
  assert.doesNotMatch(await readFile(path.join(process.cwd(), 'tools/desktop-owners.ps1'), 'utf8'), /CommandLine|Stop-Process|\.Kill\(|Get-Content|Remove-Item|RmShutdown/i);
});

const folders: AccountFolder[] = [{ accountId: 'account:existing', folder: '/synthetic/normal' }, { accountId: 'account:one', folder: '/synthetic/one' }];
test('a window gets the account of the folder it uses, only for the same process', async () => {
  let calls = 0; let owners: LockOwner[] = [{ file: 1, pid: 11, started: '2026-12-30T09:00:00.2Z' }, { file: 0, pid: 12, started: '2026-12-30T09:01:00Z' }];
  const accounts = new InstanceAccounts(async () => folders, async files => { calls++; assert.equal(files.length, 2); return owners; });
  const labels = async () => (await accounts.label(snapshot())).processes.map(item => item.accountId);
  assert.deepEqual(await labels(), [undefined, 'account:one', undefined, undefined]);
  for (let i = 0; i < 5; i++) await labels();
  assert.equal(calls, 3, 'an incomplete answer is asked for again twice, not forever');
  owners = [{ file: 1, pid: 11, started: '2026-12-30T07:00:00Z' }];
  const reused = new InstanceAccounts(async () => folders, async () => owners);
  assert.equal((await reused.label(snapshot())).processes.some(item => item.accountId), false);
  const failing = new InstanceAccounts(async () => folders, async () => { throw new Error('no'); });
  assert.equal((await failing.label(snapshot())).processes.length, 4);
  assert.deepEqual(readOwners('{"owners":[{"file":0,"pid":1,"started":"bad"},null]}'), []);
});
test('child processes take the account of their window, and branches start closed', () => {
  const data = snapshot(); const rows = SessionState.observedRows({ ...data, processes: data.processes.map(item => item.pid === 11 ? { ...item, accountId: 'account:one' } : item) });
  assert.deepEqual(rows.map(item => [item.pid, item.accountId, item.accountSource]), [[10, null, null], [11, 'account:one', 'folder'], [12, 'account:one', 'folder'], [13, 'account:one', 'folder']]);
  const closed = SessionState.newBranches(rows, new Set());
  assert.deepEqual(closed, [row]);
  assert.deepEqual(SessionState.visibleRows(rows, 'all', '', closed).map(item => 'pid' in item && item.pid), [10, 11]);
  assert.deepEqual(SessionState.newBranches(rows, new Set(closed)), []);
});
