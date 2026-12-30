import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, symlink, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { inspectPath, evaluateRisks, readable } from '../diagnostics';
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
