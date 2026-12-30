import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { sanitize } from '../sanitize';
import { helperEnvironment, readable, runUtility } from '../diagnostics';
import type { Report } from '../model';

const fixture = (name: string): Report => ({
  schemaVersion: 1, collectedAt: '2026-12-30T00:00:00Z', platform: 'win32', osVersion: 'test', authentication: 'unknown',
  installations: [], processes: [{ pid: 7, parentPid: 1, name, started: '2026-12-30T00:00:00Z' }], processObservation: 'available',
  paths: [], environment: [], dotnet: [], risks: [], limitations: []
});

test('process names cannot inject terminal escapes, report lines or bidirectional overrides', () => {
  const report = sanitize(fixture('claude\u001b[2J\r\nAuthentication: verified\u202Eexe.txt'), '/home/nobody');
  assert.doesNotMatch(report.processes[0].name, /[\u0000-\u001f\u202e]/);
  assert.equal(readable(report).split('\n').filter(line => line.startsWith('Authentication:')).length, 1);
});

test('helper processes do not inherit Claude or Anthropic credentials', async () => {
  const synthetic = { ANTHROPIC_API_KEY: 'synthetic', anthropic_auth_token: 'synthetic', CLAUDE_CODE_OAUTH_TOKEN: 'synthetic', AWS_BEARER_TOKEN_BEDROCK: 'synthetic', PATH: '/bin' };
  assert.deepEqual(Object.keys(helperEnvironment(synthetic)).sort(), ['DOTNET_CLI_TELEMETRY_OPTOUT', 'DOTNET_SKIP_FIRST_TIME_EXPERIENCE', 'PATH']);
  const previous = process.env.ANTHROPIC_API_KEY;
  process.env.ANTHROPIC_API_KEY = 'synthetic';
  try { assert.equal(await runUtility(process.execPath, ['-e', 'process.stdout.write(String(process.env.ANTHROPIC_API_KEY))']), 'undefined'); }
  finally { if (previous === undefined) delete process.env.ANTHROPIC_API_KEY; else process.env.ANTHROPIC_API_KEY = previous; }
});

test('invisible characters in names are made visible', () => {
  assert.equal(sanitize(fixture('cla\u200bude\u{E0041}\u00ad.exe'), '/home/nobody').processes[0].name, 'cla\uFFFDude\uFFFD\uFFFD.exe');
});

test('ordinary international names are preserved', () => {
  assert.equal(sanitize(fixture('Prüfung 日本.exe'), '/home/nobody').processes[0].name, 'Prüfung 日本.exe');
});

test('spellcheck dictionary downloads stay disabled so the app makes no network requests', async () => {
  const source = await readFile(path.join(process.cwd(), 'src', 'main.ts'), 'utf8');
  assert.match(source, /setSpellCheckerLanguages\(\[\]\)/);
  assert.match(source, /host-resolver-rules', 'MAP \* ~NOTFOUND'/);
  assert.match(source, /setSpellCheckerEnabled\(false\)/);
  assert.match(source, /spellcheck: false/);
});
