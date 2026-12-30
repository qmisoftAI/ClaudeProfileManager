import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, symlink, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { inspectPath, inspectHints, windowsDesktopHints, evaluateRisks, readable } from '../diagnostics';
import { sanitize } from '../sanitize';
import type { Report } from '../model';

const fixture = (): Report => ({ schemaVersion: 1, collectedAt: '2026-12-30T00:00:00Z', platform: 'win32', osVersion: 'Windows', authentication: 'unknown', installations: [], processes: [], processObservation: 'unavailable', paths: [], environment: [], dotnet: [], risks: [], limitations: [] });
test('exports redact home, email and token-shaped paths; discard unexpected secret fields', () => {
  const r = fixture();
  r.paths.push({ label: 'config', path: 'C:\\Users\\Alice\\user@example.com\\sk-ant-secret', state: 'present' });
  (r as unknown as Record<string, unknown>).token = 'do-not-export';
  const text = JSON.stringify(sanitize(r, 'C:\\Users\\Alice'));
  assert.ok(!text.includes('Alice') && !text.includes('user@example.com') && !text.includes('sk-ant-secret') && !text.includes('do-not-export'));
  assert.ok(text.includes('<HOME>'));
});
test('presence of authentication environment adds warning without values', () => {
  const r = fixture(); r.environment = [{ name: 'ANTHROPIC_API_KEY', present: true }];
  assert.ok(evaluateRisks(r).some(r => r.code === 'AUTH_ENV_PRESENT'));
  assert.ok(evaluateRisks(r).some(r => r.code === 'ISOLATION_UNVERIFIED'));
});
test('metadata inspection never reads credential contents and distinguishes absent paths', async () => {
  const root = await mkdtemp(path.join(process.cwd(), '.test-'));
  try {
    const file = path.join(root, '.credentials.json'); await writeFile(file, 'secret-content');
    assert.equal(await inspectPath(file), 'present');
    assert.equal(await inspectPath(path.join(root, 'missing')), 'missing');
  } finally { await rm(root, { recursive: true, force: true }); }
});
test('junction/symlink ancestor is skipped before descending', async t => {
  const root = await mkdtemp(path.join(process.cwd(), '.test-'));
  try {
    const target = path.join(root, 'target'); await mkdir(target); await writeFile(path.join(target, 'credential'), 'secret');
    const link = path.join(root, 'link');
    try { await symlink(target, link, process.platform === 'win32' ? 'junction' : 'dir'); }
    catch { t.skip('Link creation unavailable'); return; }
    assert.equal(await inspectPath(path.join(link, 'credential')), 'link-skipped');
  } finally { await rm(root, { recursive: true, force: true }); }
});
test('readable report includes risks, unknown status, and limitations', () => {
  const r = fixture(); r.risks = evaluateRisks(r); r.limitations.push('Partial discovery');
  const text = readable(r); assert.match(text, /Authentication: unknown/); assert.match(text, /ISOLATION_UNVERIFIED/); assert.match(text, /Partial discovery/);
});
// Synthetic family name: the real one always comes from the detected Appx package.
const FAMILY = 'Claude_abcdefghjkmnp';
async function desktopStates(create: string[], families: unknown): Promise<Record<string, string>> {
  const root = await mkdtemp(path.join(process.cwd(), '.test-'));
  try {
    const roaming = path.join(root, 'Roaming'), local = path.join(root, 'Local');
    for (const file of create) { await mkdir(path.dirname(path.join(root, file)), { recursive: true }); await writeFile(path.join(root, file), 'not-read'); }
    const paths = await inspectHints(windowsDesktopHints(roaming, local, families));
    return Object.fromEntries(paths.map(p => [p.label, p.state]));
  } finally { await rm(root, { recursive: true, force: true }); }
}
const PACKAGED_FILE = path.join('Local', 'Packages', FAMILY, 'LocalCache', 'Roaming', 'Claude', 'claude_desktop_config.json');
const UNPACKAGED_FILE = path.join('Roaming', 'Claude', 'claude_desktop_config.json');
test('packaged Desktop configuration is found while the unpackaged location is separately missing', async () => {
  assert.deepEqual(await desktopStates([PACKAGED_FILE], [FAMILY, FAMILY]), {
    'Desktop configuration (unpackaged install)': 'missing',
    'Desktop MCP metadata (unpackaged install; contents not read)': 'missing',
    [`Desktop configuration (packaged install ${FAMILY})`]: 'present',
    [`Desktop MCP metadata (packaged install ${FAMILY}; contents not read)`]: 'present'
  });
});
test('detected package without a configuration folder is reported missing', async () => {
  const states = await desktopStates([], [FAMILY]);
  assert.equal(states[`Desktop configuration (packaged install ${FAMILY})`], 'missing');
  assert.equal(states[`Desktop MCP metadata (packaged install ${FAMILY}; contents not read)`], 'missing');
});
test('unpackaged Desktop configuration is found without inventing a packaged location', async () => {
  for (const families of [undefined, []]) assert.deepEqual(await desktopStates([UNPACKAGED_FILE], families), {
    'Desktop configuration (unpackaged install)': 'present',
    'Desktop MCP metadata (unpackaged install; contents not read)': 'present'
  });
});
test('malformed package family names never become path components', () => {
  assert.equal(windowsDesktopHints('roaming', 'local', ['..', '..\\..\\x_abcdefghjkmnp', 'Claude/../x_abcdefghjkmnp', 'Claude', 7, null]).length, 2);
  assert.equal(windowsDesktopHints('roaming', 'local', FAMILY).length, 2);
});
