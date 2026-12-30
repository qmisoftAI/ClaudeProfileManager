import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { access, mkdir, mkdtemp, readFile, readdir, rename, rm, symlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { DesktopSwitch, openDesktopAs, validEmail, parkedFolder, readDesktopInfo, type DesktopControl, type DesktopProcess } from '../desktop-switch';
import { EXISTING_LOGIN } from '../launcher';

// Synthetic folders and a fake Desktop only: no Claude process or login is involved.
const FAMILY = 'Claude_0123456789abc';
const added = `account:${randomUUID()}`;
const process = (kind: DesktopProcess['kind'], pid: number): DesktopProcess => ({ pid, kind, name: 'claude.exe', started: '2026-12-30T09:00:00Z' });
interface Fake { root: string; local: string; live: string; desktop: DesktopSwitch; calls: string[]; processes: DesktopProcess[]; control: DesktopControl; seen: () => Promise<string>; open: () => Promise<void> }
async function setup(work: (fake: Fake) => Promise<void>): Promise<void> {
  const base = await mkdtemp(path.join(globalThis.process.cwd(), '.test-desktop-'));
  const local = path.join(base, 'Local'), root = path.join(local, 'ClaudeProfileManager'), live = path.join(local, 'Claude-Data', FAMILY.toLowerCase());
  await mkdir(live, { recursive: true });
  await writeFile(path.join(live, 'login'), 'existing'); await writeFile(path.join(live, '.user-data-here'), 'marker');
  const fake = { root, local, live, calls: [], processes: [] } as unknown as Fake;
  fake.open = async () => { fake.processes = [process('app', 100)]; await mkdir(live, { recursive: true }); await writeFile(path.join(live, 'lockfile'), ''); };
  fake.control = {
    info: async () => ({ installed: true, family: FAMILY, version: '1.0', processes: [...fake.processes] }),
    close: async tasks => { fake.calls.push(`close:${tasks.join(',')}`); fake.processes = []; await rm(path.join(live, 'lockfile'), { force: true }); },
    holders: async () => ({ cowork: true, holders: [{ pid: 400, name: 'cowork-svc.exe', service: 'CoworkVMService' }] }),
    stopCowork: async () => { fake.calls.push('stop-cowork'); },
    closeHelpers: async () => { fake.processes = fake.processes.filter(item => item.kind !== 'helper'); },
    start: async () => { fake.calls.push('start'); await fake.open(); }
  };
  fake.seen = () => readFile(path.join(live, 'login'), 'utf8');
  fake.desktop = new DesktopSwitch(root, local, fake.control, 1);
  try { await fake.open(); await work(fake); } finally { await rm(base, { recursive: true, force: true }); }
}
const missing = (target: string) => assert.rejects(access(target));

test('switching there and back moves whole folders and keeps every login', () => setup(async fake => {
  const first = await fake.desktop.prepare(added);
  assert.equal(first.firstUse, true); assert.deepEqual(fake.calls, []); assert.equal(await fake.seen(), 'existing');
  assert.deepEqual(await fake.desktop.apply(first.id), { active: added, firstUse: true, restarted: true });
  assert.deepEqual(fake.calls, ['close:', 'start']);
  assert.deepEqual((await readdir(fake.live)).sort(), ['.user-data-here', 'lockfile']);
  assert.equal(await readFile(path.join(parkedFolder(fake.root, EXISTING_LOGIN), 'login'), 'utf8'), 'existing');
  await writeFile(path.join(fake.live, 'login'), 'added');
  assert.deepEqual(await fake.desktop.view([EXISTING_LOGIN, added]), { supported: true, active: added, prepared: [EXISTING_LOGIN, added] });
  await fake.desktop.apply((await fake.desktop.prepare(EXISTING_LOGIN)).id);
  assert.equal(await fake.seen(), 'existing'); await missing(parkedFolder(fake.root, EXISTING_LOGIN));
  const again = await fake.desktop.prepare(added); assert.equal(again.firstUse, false);
  await fake.desktop.apply(again.id); assert.equal(await fake.seen(), 'added');
}));
test('the written way back names both folders and no account', () => setup(async fake => {
  await fake.desktop.apply((await fake.desktop.prepare(added)).id);
  const guide = await readFile(fake.desktop.guide, 'utf8');
  assert.ok(guide.includes(fake.live) && guide.includes(parkedFolder(fake.root, EXISTING_LOGIN))); assert.ok(!guide.includes(added.slice(8)));
}));
test('nothing closes without a current confirmation, or when new work has started', () => setup(async fake => {
  await assert.rejects(fake.desktop.apply('other'), /out of date/);
  fake.processes.push(process('task', 200));
  const plan = await fake.desktop.prepare(added);
  fake.processes.push(process('task', 201));
  await assert.rejects(fake.desktop.apply(plan.id), /New Claude work/); await assert.rejects(fake.desktop.apply(plan.id), /out of date/);
  assert.deepEqual(fake.calls, []); assert.equal(await fake.seen(), 'existing');
  await fake.desktop.apply((await fake.desktop.prepare(added)).id); assert.equal(fake.calls[0], 'close:200,201');
}));
test('a restarted Chrome helper is not treated as Claude work and does not block the switch', () => setup(async fake => {
  const plan = await fake.desktop.prepare(added);
  fake.processes.push(process('helper', 300));
  const close = fake.control.close; fake.control.close = async tasks => { await close(tasks, false); fake.processes = [process('helper', 301)]; };
  assert.equal((await fake.desktop.apply(plan.id)).active, added);
}));
test('Desktop that does not close is left on its account', () => setup(async fake => {
  const close = fake.control.close; const forced: boolean[] = [];
  fake.control.close = async (_tasks, force) => { forced.push(force); };
  const first = await fake.desktop.prepare(added); assert.equal(first.force, false);
  await assert.rejects(fake.desktop.apply(first.id), /still running: claude\.exe \(process 100\)/);
  assert.equal(forced.includes(true), false); assert.deepEqual(fake.calls, []); await missing(parkedFolder(fake.root, EXISTING_LOGIN));
  assert.equal(await fake.seen(), 'existing'); assert.equal((await fake.desktop.view([added])).active, EXISTING_LOGIN);
  // Only a second confirmation forces it.
  fake.control.close = async (tasks, force) => { forced.push(force); await close(tasks, force); };
  const second = await fake.desktop.prepare(added); assert.equal(second.force, true);
  await fake.desktop.apply(second.id); assert.equal(forced.at(-1), true);
}));
test('Desktop that starts again while closing is closed again before any folder moves', () => setup(async fake => {
  const close = fake.control.close; let restarts = 2;
  fake.control.close = async (tasks, force) => { await missing(parkedFolder(fake.root, EXISTING_LOGIN)); await close(tasks, force); if (restarts-- > 0) await fake.open(); };
  await fake.desktop.apply((await fake.desktop.prepare(added)).id);
  assert.equal(fake.calls.filter(call => call.startsWith('close')).length, 3); assert.equal((await fake.desktop.view([])).active, added);
}));
test('a locked folder names its holder, and the Cowork service stops only after a new confirmation', () => setup(async fake => {
  const inner = fake.desktop as unknown as { move(a: string, b: string): Promise<void> };
  const move = inner.move.bind(fake.desktop); inner.move = async () => { throw new Error('locked'); };
  const first = await fake.desktop.prepare(added); assert.equal(first.stopCowork, false);
  await assert.rejects(fake.desktop.apply(first.id), /cowork-svc\.exe \(process 400\).*administrator/);
  assert.equal(fake.calls.includes('stop-cowork'), false); assert.equal(await fake.seen(), 'existing');
  inner.move = move;
  const second = await fake.desktop.prepare(added); assert.equal(second.stopCowork, true); assert.equal(fake.calls.includes('stop-cowork'), false);
  await fake.desktop.apply(second.id); assert.equal(fake.calls.includes('stop-cowork'), true);
}));
test('Desktop can always be opened with the login in use, also after a failed switch', () => setup(async fake => {
  await fake.desktop.open(); assert.deepEqual(fake.calls, ['start']);
  const inner = fake.desktop as unknown as { move(a: string, b: string): Promise<void> }; inner.move = async () => { throw new Error('locked'); };
  await assert.rejects(fake.desktop.apply((await fake.desktop.prepare(added)).id));
  fake.calls.length = 0; await fake.desktop.open(); assert.deepEqual(fake.calls, ['start']); assert.equal(await fake.seen(), 'existing');
}));
test('a failed second move puts the previous account back', () => setup(async fake => {
  await fake.desktop.apply((await fake.desktop.prepare(added)).id);
  await writeFile(path.join(fake.live, 'login'), 'added');
  const plan = await fake.desktop.prepare(EXISTING_LOGIN);
  const inner = fake.desktop as unknown as { move(a: string, b: string): Promise<void> };
  const move = inner.move.bind(fake.desktop);
  inner.move = async (a, b) => { if (a === parkedFolder(fake.root, EXISTING_LOGIN)) throw new Error('blocked'); return move(a, b); };
  await assert.rejects(fake.desktop.apply(plan.id), /previous account is back/);
  assert.equal(await fake.seen(), 'added'); assert.equal((await fake.desktop.view([])).active, added);
}));
test('a folder Desktop recreates during the switch is kept, never deleted', () => setup(async fake => {
  const inner = fake.desktop as unknown as { move(a: string, b: string): Promise<void> };
  const move = inner.move.bind(fake.desktop);
  inner.move = async (a, b) => { await move(a, b); if (b === parkedFolder(fake.root, EXISTING_LOGIN)) { await mkdir(fake.live); await writeFile(path.join(fake.live, 'login'), 'recreated'); } };
  await assert.rejects(fake.desktop.apply((await fake.desktop.prepare(added)).id), /previous account is back/);
  assert.equal(await fake.seen(), 'existing');
  const kept = (await readdir(path.join(fake.root, 'desktop'))).filter(name => name.startsWith('unexpected-'));
  assert.equal(kept.length, 1); assert.equal(await readFile(path.join(fake.root, 'desktop', kept[0], 'login'), 'utf8'), 'recreated');
}));
test('an interrupted switch is undone or completed on the next attempt', () => setup(async fake => {
  await fake.desktop.apply((await fake.desktop.prepare(added)).id);
  await writeFile(path.join(fake.live, 'login'), 'added'); await fake.control.close([], false);
  const file = path.join(fake.root, 'desktop.json'), away = parkedFolder(fake.root, added);
  const interrupted = JSON.stringify({ version: 1, live: fake.live, active: added, switching: { from: added, to: EXISTING_LOGIN, fresh: false } });
  // Stopped between the two moves: the previous account returns.
  await rename(fake.live, away); await writeFile(file, interrupted);
  assert.equal((await fake.desktop.prepare(EXISTING_LOGIN)).accountId, EXISTING_LOGIN); assert.equal(await fake.seen(), 'added');
  // Stopped after both moves: the switch counts as done.
  await rename(fake.live, away); await rename(parkedFolder(fake.root, EXISTING_LOGIN), fake.live); await writeFile(file, interrupted);
  await assert.rejects(fake.desktop.prepare(EXISTING_LOGIN), /already opens/); assert.equal(await fake.seen(), 'existing');
}));
test('unknown, linked or changed data folders stop the switch', () => setup(async fake => {
  const other = path.join(fake.local, 'Packages', FAMILY, 'LocalCache', 'Roaming', 'Claude');
  await mkdir(other, { recursive: true }); await writeFile(path.join(other, 'lockfile'), '');
  await assert.rejects(fake.desktop.prepare(added), /could not be identified/);
  await rm(path.join(other, 'lockfile')); await fake.desktop.apply((await fake.desktop.prepare(added)).id);
  await rm(path.join(fake.live, 'lockfile')); await writeFile(path.join(other, 'lockfile'), '');
  await assert.rejects(fake.desktop.prepare(EXISTING_LOGIN), /another data folder/);
  await writeFile(path.join(fake.root, 'desktop.json'), JSON.stringify({ version: 1, live: path.join(fake.local, 'Other'), active: added }));
  await assert.rejects(fake.desktop.prepare(EXISTING_LOGIN), /not readable/);
}));
test('setting an account up again keeps its old folder and never touches the original or the active one', () => setup(async fake => {
  await assert.rejects(fake.desktop.reset(added), /no Claude Desktop folder/); await assert.rejects(fake.desktop.reset(EXISTING_LOGIN), /original login/);
  await fake.desktop.apply((await fake.desktop.prepare(added)).id); await writeFile(path.join(fake.live, 'login'), 'wrong');
  await assert.rejects(fake.desktop.reset(added), /uses this account now/);
  await fake.desktop.apply((await fake.desktop.prepare(EXISTING_LOGIN)).id); await fake.desktop.reset(added);
  const [kept] = await readdir(path.join(fake.root, 'desktop')); assert.match(kept, /^replaced-/);
  assert.equal(await readFile(path.join(fake.root, 'desktop', kept, 'login'), 'utf8'), 'wrong');
  assert.equal((await fake.desktop.prepare(added)).firstUse, true); assert.equal(await fake.seen(), 'existing');
}));
test('a linked data folder is refused', () => setup(async fake => {
  const real = `${fake.live}-real`; await rename(fake.live, real);
  try { await symlink(real, fake.live, 'junction'); } catch { return; }
  await assert.rejects(fake.desktop.prepare(added), /linked/);
}));
test('a closed Desktop must be opened once before the first switch', () => setup(async fake => {
  await fake.control.close([], false); await assert.rejects(fake.desktop.prepare(added), /Open Claude Desktop once/);
}));
test('Desktop opens for a complete e-mail only, in a separate folder that never holds the address', async () => {
  for (const bad of ['', 'name', 'name@host', 'a b@example.com', 'a"@example.com', 'a&b@example.com', null]) { assert.equal(validEmail(bad), false); await assert.rejects(openDesktopAs(bad), /complete e-mail/); }
  assert.equal(validEmail('name@example.com'), true);
  const source = await readFile(path.join(globalThis.process.cwd(), 'tools/open-claude.ps1'), 'utf8');
  assert.match(source, /ClaudeAccount-\$id/); assert.doesNotMatch(source, /Get-Content|\bMove-Item|Kill|Stop-|Invoke-Expression/i);
});
test('account ids and process lists are validated', () => {
  for (const bad of ['../x', `${added}/..`, '', null]) assert.throws(() => parkedFolder('/data', bad));
  assert.equal(readDesktopInfo('{"installed":false}').installed, false);
  const reply = (item: object) => JSON.stringify({ installed: true, family: FAMILY, version: '20.1', processes: [item] });
  assert.equal(readDesktopInfo(reply({ pid: 50, name: 'a<b>.exe', kind: 'app', started: 'x' })).processes[0].name, 'a?b?.exe');
  for (const bad of ['', '[]', reply({ pid: 0, name: 'x', kind: 'app' }), reply({ pid: 50, name: 'x', kind: 'system' })]) assert.throws(() => readDesktopInfo(bad));
});
test('the Desktop script identifies processes by folder and never reads command lines', async () => {
  const source = await readFile(path.join(globalThis.process.cwd(), 'tools/desktop-control.ps1'), 'utf8');
  assert.doesNotMatch(source, /CommandLine|Get-Content|Remove-Item|Set-Item|Invoke-Expression|taskkill|Stop-Process/i);
  assert.match(source, /kind -ne 'child'/); assert.match(source, /chrome-native-host/);
});
