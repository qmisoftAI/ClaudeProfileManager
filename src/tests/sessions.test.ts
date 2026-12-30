import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import sessionState from '../ui/session-state.js';
import { liveSnapshot } from '../live-sessions';
import type { Report } from '../model';
import { relevantProcesses } from '../process-tree';

const now = '2026-12-30T12:00:00Z';
const processRow = { pid: 12, parentPid: 2, name: 'claude.exe', started: now };
function report(processObservation: Report['processObservation']): Report {
  return { schemaVersion: 1, collectedAt: now, platform: 'win32', osVersion: 'Windows', authentication: 'unknown', installations: [], processes: [processRow, { ...processRow, pid: 2, name: 'powershell.exe' }], processObservation, paths: [], environment: [], dotnet: [], risks: [], limitations: [] };
}
test('live snapshot labels parent context distinctly and does not infer account identity', () => {
  const result = liveSnapshot(report('available'));
  assert.equal(result.processes.length, 2);
  assert.equal(result.processes.find(p => p.pid === 12)?.role, 'claude');
  assert.equal(result.processes.find(p => p.pid === 2)?.role, 'context');
  assert.equal(Object.hasOwn(result.processes[0], 'account'), false);
});
test('failed collection is distinct from a successful empty process observation', () => {
  assert.equal(liveSnapshot(report('unavailable')).available, false);
  assert.deepEqual(liveSnapshot(report('unavailable')).processes, []);
  const empty = report('available'); empty.processes = [];
  assert.equal(liveSnapshot(empty).available, true);
  assert.deepEqual(liveSnapshot(empty).processes, []);
});
test('selection follows PID plus start time, never PID alone', () => {
  const rows = sessionState.observedRows({ available: true, processes: [processRow] });
  const id = rows[0].id;
  assert.equal(sessionState.retainSelection(id, rows, true), id);
  const replacement = sessionState.observedRows({ available: true, processes: [{ ...processRow, started: '2026-12-30T13:00:00Z' }] });
  assert.equal(sessionState.retainSelection(id, replacement, true), null);
  assert.equal(sessionState.retainSelection(id, [], true), null);
});
test('unknown start time clears an observed selection on the next successful snapshot', () => {
  const rows = sessionState.observedRows({ available: true, processes: [{ ...processRow, started: 'unknown' }] });
  assert.equal(sessionState.retainSelection(rows[0].id, rows, false), rows[0].id);
  assert.equal(sessionState.retainSelection(rows[0].id, rows, true), null);
});
test('accounts keep only known fields across storage restore', () => {
  const account = sessionState.createAccount(' Research ', ' C:\\project ', 'violet', randomUUID(), now);
  const restored = sessionState.accountsFromStorage(JSON.stringify({ version: 1, accounts: [{ ...account, status: 'running', token: 'not-allowed' }] }));
  assert.equal(restored.length, 1);
  assert.equal(restored[0].kind, 'account');
  assert.equal(restored[0].name, 'Research');
  assert.equal(Object.hasOwn(restored[0], 'status'), false);
  assert.equal(Object.hasOwn(restored[0], 'token'), false);
  assert.equal(sessionState.retainSelection(account.id, restored, true), account.id);
});
test('malformed, unsupported and duplicate persisted accounts are rejected', () => {
  assert.deepEqual(sessionState.accountsFromStorage('not json'), []);
  assert.deepEqual(sessionState.accountsFromStorage(JSON.stringify({ version: 2, accounts: [] })), []);
  const account = sessionState.createAccount('Personal', '', 'blue', randomUUID(), now);
  const result = sessionState.accountsFromStorage(JSON.stringify({ version: 1, accounts: [null, account, account, { ...account, id: 'outside-root' }] }));
  assert.equal(result.length, 1);
});
test('no arbitrary session cap and selection never mutates other rows', () => {
  const accounts = Array.from({ length: 350 }, (_, i) => sessionState.createAccount(`Task ${i}`, '', 'blue', randomUUID(), now));
  const before = JSON.stringify(accounts);
  assert.equal(sessionState.accountsFromStorage(JSON.stringify({ version: 1, accounts: accounts })).length, 350);
  assert.equal(sessionState.retainSelection(accounts[349].id, accounts, false), accounts[349].id);
  assert.equal(JSON.stringify(accounts), before);
});
test('search and filtering preserve selection even when the row is hidden', () => {
  const account = sessionState.createAccount('Research', '/work/client', 'mint', randomUUID(), now);
  const rows = [...sessionState.observedRows({ available: true, processes: [processRow] }), account];
  assert.equal(sessionState.visibleRows(rows, 'account', 'CLIENT')[0].id, account.id);
  assert.equal(sessionState.visibleRows(rows, 'observed', '12').length, 1);
  assert.deepEqual(sessionState.visibleRows(rows, 'all', 'missing'), []);
  assert.equal(sessionState.retainSelection(account.id, rows, false), account.id);
});
test('account creation requires valid bounded metadata and a whitelisted color', () => {
  assert.throws(() => sessionState.createAccount(' ', '', 'blue', randomUUID(), now));
  assert.throws(() => sessionState.createAccount('x'.repeat(61), '', 'blue', randomUUID(), now));
  assert.throws(() => sessionState.createAccount('Task', '', 'url(evil)', randomUUID(), now));
});
test('security wizard preferences restore a summary but never restore an approval bypass', () => {
  const restored = sessionState.securityPreferencesFromStorage(JSON.stringify({ version: 1, toolAccess: 'isolated-debug', network: 'ask', approval: 'never', token: 'discard' }));
  assert.deepEqual(restored, { toolAccess: 'isolated-debug', network: 'ask', approval: 'always-ask' });
  assert.equal(sessionState.securityPreferencesFromStorage(JSON.stringify({ version: 1, toolAccess: 'full-host-control', network: 'ask' })), null);
  const account = sessionState.createAccount('Browser tests', '', 'blue', randomUUID(), now, { toolAccess: 'isolated-debug', network: 'ask' });
  assert.equal(account.kind, 'account'); assert.equal(account.approval, 'always-ask');
  assert.equal(Object.hasOwn(account, 'enforced'), false);
});
test('tree includes arbitrary descendants and parent context but excludes unrelated siblings', () => {
  const all = [
    { ...processRow, pid: 1, parentPid: 0, name: 'powershell.exe' },
    { ...processRow, pid: 2, parentPid: 1 },
    { ...processRow, pid: 3, parentPid: 2, name: 'node.exe' },
    { ...processRow, pid: 4, parentPid: 3, name: 'git.exe' },
    { ...processRow, pid: 5, parentPid: 1, name: 'unrelated.exe' }
  ];
  const projected = relevantProcesses(all);
  assert.deepEqual(projected.map(p => [p.pid, p.role]), [[1, 'context'], [2, 'claude'], [3, 'subprocess'], [4, 'subprocess']]);
  const rows = sessionState.observedRows({ available: true, processes: projected });
  assert.deepEqual(rows.map(row => row.depth), [0, 1, 2, 3]);
  assert.equal(sessionState.visibleRows(rows, 'all', '', [rows[1].id]).length, 2);
  const filtered = sessionState.visibleRows(rows, 'subprocess', 'git', [rows[1].id]);
  assert.equal(filtered.length, 4);
  assert.equal(filtered[0].contextOnly, true);
  assert.equal(filtered[3].contextOnly, false);
});
test('aliases are local labels keyed to PID and start timestamp and never become account facts', () => {
  const id = `process:${processRow.pid}:${processRow.started}`;
  const aliases = sessionState.aliasesFromStorage(JSON.stringify({ version: 1, aliases: [{ id, name: 'Client project', token: 'discard' }, { id: 'process:12:unknown', name: 'Unreliable' }] }));
  assert.deepEqual(aliases, { [id]: 'Client project' });
  const rows = sessionState.observedRows({ available: true, processes: [processRow] }, aliases);
  assert.equal(rows[0].name, 'Client project');
  assert.equal(rows[0].executable, 'claude.exe');
  assert.equal(Object.hasOwn(rows[0], 'account'), false);
  assert.equal(sessionState.visibleRows(rows, 'all', 'client').length, 1);
  assert.equal(sessionState.visibleRows(rows, 'all', 'claude.exe').length, 1);
  const replacement = sessionState.observedRows({ available: true, processes: [{ ...processRow, started: '2026-12-30T14:00:00Z' }] }, aliases);
  assert.equal(replacement[0].name, 'claude.exe');
});
test('cyclic and missing parents cannot trap tree traversal; impossible chronology is rejected', () => {
  const rows = sessionState.observedRows({ available: true, processes: [{ ...processRow, pid: 1, parentPid: 2 }, { ...processRow, pid: 2, parentPid: 1 }, { ...processRow, pid: 3, parentPid: 99 }] });
  assert.equal(rows.length, 3);
  assert.equal(new Set(rows.map(row => row.id)).size, 3);
  assert.equal(sessionState.visibleRows(rows, 'all', 'claude').length, 3);
  const chronology = sessionState.observedRows({ available: true, processes: [{ ...processRow, pid: 1, parentPid: 0, started: '2026-12-30T15:00:00Z' }, { ...processRow, pid: 2, parentPid: 1 }] });
  assert.ok(chronology.every(row => row.parentId === null));
});
test('session drafts saved by earlier versions become accounts', () => {
  const uuid = randomUUID();
  const legacy = { id: `draft:${uuid}`, kind: 'draft', name: 'Work', directory: 'G:\\work', color: 'violet', createdAt: now, toolAccess: 'read-only', network: 'off', token: 'discard' };
  const migrated = sessionState.accountsFromLegacyDrafts(JSON.stringify({ version: 1, drafts: [legacy, null, { ...legacy, id: 'other' }] }));
  assert.deepEqual(migrated, [{ id: `account:${uuid}`, kind: 'account', name: 'Work', directory: 'G:\\work', color: 'violet', createdAt: now, toolAccess: 'read-only', network: 'off', approval: 'always-ask' }]);
  assert.deepEqual(sessionState.accountsFromStorage(JSON.stringify({ version: 1, accounts: migrated })), migrated);
  assert.deepEqual(sessionState.accountsFromLegacyDrafts(null), []);
  assert.deepEqual(sessionState.accountsFromLegacyDrafts('not json'), []);
});
test('the active account falls back to the existing login and never claims a sign-in', () => {
  const account = sessionState.createAccount('Work', '', 'blue', randomUUID(), now);
  const saved = JSON.stringify({ version: 1, id: account.id });
  assert.equal(sessionState.activeAccountFromStorage(saved, [account]), account.id);
  for (const [text, list] of [[saved, []], [null, [account]], ['not json', [account]], [JSON.stringify({ version: 2, id: account.id }), [account]]] as const) assert.equal(sessionState.activeAccountFromStorage(text, [...list]), sessionState.existingLogin.id);
  for (const item of [account, sessionState.existingLogin]) assert.equal(Object.keys(item).some(key => /auth|login|signed|status/i.test(key)), false);
  assert.deepEqual(sessionState.accountsFromStorage(JSON.stringify({ version: 1, accounts: [{ ...account, id: sessionState.existingLogin.id }] })), []);
});
test('several processes of one Claude count as one instance', () => {
  const rows = sessionState.observedRows({ available: true, processes: relevantProcesses([
    { ...processRow, pid: 1, parentPid: 0, name: 'explorer.exe' },
    { ...processRow, pid: 2, parentPid: 1 }, { ...processRow, pid: 3, parentPid: 2 }, { ...processRow, pid: 4, parentPid: 2 },
    { ...processRow, pid: 5, parentPid: 4, name: 'node.exe' }, { ...processRow, pid: 6, parentPid: 5 },
    { ...processRow, pid: 7, parentPid: 1 }
  ]) });
  assert.deepEqual(rows.filter(row => row.instance).map(row => row.pid), [2, 7]);
  assert.equal(rows.filter(row => row.role === 'claude').length, 5);
});
test('an instance is tied to an account only by PID plus start time', () => {
  const accountId = `account:${randomUUID()}`;
  const started = sessionState.startedFromStorage(JSON.stringify({ version: 1, instances: [{ accountId, pid: 12, started: '2026-12-30T12:00:00.4000000Z', token: 'discard' }, { accountId: 'other', pid: 1, started: now }] }));
  assert.deepEqual(started, [{ accountId, pid: 12, started: '2026-12-30T12:00:00.4000000Z' }]);
  const processes = [processRow, { ...processRow, pid: 13, parentPid: 12, name: 'node.exe', role: 'subprocess' }, { ...processRow, pid: 20 }];
  assert.deepEqual(sessionState.observedRows({ available: true, processes }, {}, started).map(row => row.accountId), [accountId, accountId, null]);
  const reused = [{ ...processRow, started: '2026-12-30T13:00:00Z' }];
  assert.equal(sessionState.observedRows({ available: true, processes: reused }, {}, started)[0].accountId, null);
  assert.equal(sessionState.stillRunning(started, { observedAt: now, processes: [] }).length, 1);
  assert.equal(sessionState.stillRunning(started, { observedAt: '2026-12-30T13:00:00Z', processes: reused }).length, 0);
});
test('stored account activity keeps only times, never account details', () => {
  const id = `account:${randomUUID()}`;
  assert.deepEqual(sessionState.activityFromStorage(JSON.stringify({ version: 1, accounts: [{ id, signedIn: now, started: 'bad', email: 'discard' }, { id: 'other', signedIn: now }] })), { [id]: { signedIn: now, started: null } });
  assert.deepEqual(sessionState.activityFromStorage(null), {});
});
