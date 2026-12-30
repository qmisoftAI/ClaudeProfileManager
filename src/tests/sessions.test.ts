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
test('drafts stay drafts across storage restore and process observations', () => {
  const draft = sessionState.createDraft(' Research ', ' C:\\project ', 'violet', randomUUID(), now);
  const restored = sessionState.draftsFromStorage(JSON.stringify({ version: 1, drafts: [{ ...draft, status: 'running', token: 'not-allowed' }] }));
  assert.equal(restored.length, 1);
  assert.equal(restored[0].kind, 'draft');
  assert.equal(restored[0].name, 'Research');
  assert.equal(Object.hasOwn(restored[0], 'status'), false);
  assert.equal(Object.hasOwn(restored[0], 'token'), false);
  assert.equal(sessionState.retainSelection(draft.id, restored, true), draft.id);
});
test('malformed, unsupported and duplicate persisted drafts are rejected', () => {
  assert.deepEqual(sessionState.draftsFromStorage('not json'), []);
  assert.deepEqual(sessionState.draftsFromStorage(JSON.stringify({ version: 2, drafts: [] })), []);
  const draft = sessionState.createDraft('Personal', '', 'blue', randomUUID(), now);
  const result = sessionState.draftsFromStorage(JSON.stringify({ version: 1, drafts: [null, draft, draft, { ...draft, id: 'outside-root' }] }));
  assert.equal(result.length, 1);
});
test('no arbitrary session cap and selection never mutates other rows', () => {
  const drafts = Array.from({ length: 350 }, (_, i) => sessionState.createDraft(`Task ${i}`, '', 'blue', randomUUID(), now));
  const before = JSON.stringify(drafts);
  assert.equal(sessionState.draftsFromStorage(JSON.stringify({ version: 1, drafts })).length, 350);
  assert.equal(sessionState.retainSelection(drafts[349].id, drafts, false), drafts[349].id);
  assert.equal(JSON.stringify(drafts), before);
});
test('search and filtering preserve selection even when the row is hidden', () => {
  const draft = sessionState.createDraft('Research', '/work/client', 'mint', randomUUID(), now);
  const rows = [...sessionState.observedRows({ available: true, processes: [processRow] }), draft];
  assert.equal(sessionState.visibleRows(rows, 'draft', 'CLIENT')[0].id, draft.id);
  assert.equal(sessionState.visibleRows(rows, 'observed', '12').length, 1);
  assert.deepEqual(sessionState.visibleRows(rows, 'all', 'missing'), []);
  assert.equal(sessionState.retainSelection(draft.id, rows, false), draft.id);
});
test('draft creation requires valid bounded metadata and a whitelisted color', () => {
  assert.throws(() => sessionState.createDraft(' ', '', 'blue', randomUUID(), now));
  assert.throws(() => sessionState.createDraft('x'.repeat(61), '', 'blue', randomUUID(), now));
  assert.throws(() => sessionState.createDraft('Task', '', 'url(evil)', randomUUID(), now));
});
test('security wizard preferences restore a summary but never restore an approval bypass', () => {
  const restored = sessionState.securityPreferencesFromStorage(JSON.stringify({ version: 1, toolAccess: 'isolated-debug', network: 'ask', approval: 'never', token: 'discard' }));
  assert.deepEqual(restored, { toolAccess: 'isolated-debug', network: 'ask', approval: 'always-ask' });
  assert.equal(sessionState.securityPreferencesFromStorage(JSON.stringify({ version: 1, toolAccess: 'full-host-control', network: 'ask' })), null);
  const draft = sessionState.createDraft('Browser tests', '', 'blue', randomUUID(), now, { toolAccess: 'isolated-debug', network: 'ask' });
  assert.equal(draft.kind, 'draft'); assert.equal(draft.approval, 'always-ask');
  assert.equal(Object.hasOwn(draft, 'enforced'), false);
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
