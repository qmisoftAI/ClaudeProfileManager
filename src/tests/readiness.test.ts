import { test } from 'node:test';
import assert from 'node:assert/strict';
import { actionBlocked, checkReadiness } from '../readiness';

test('startup discovery/runtime failures are enumerated and action blocks can be explicitly overridden', () => {
  const result = checkReadiness(null, { platform: 'win32', arch: 'x64', node: '24.0.0', electron: '40.10.6' });
  assert.ok(result.checks.some(check => check.id === 'electron-baseline' && check.status === 'error'));
  assert.ok(result.checks.some(check => check.id === 'collection' && check.status === 'error'));
  assert.equal(actionBlocked(result, 'inspect-settings'), true);
  result.overrideActive = true;
  assert.equal(actionBlocked(result, 'inspect-settings'), false);
  assert.ok(result.checks.some(check => check.status === 'error'));
  assert.ok(result.checks.find(check => check.id === 'launch')?.detail.includes('does not support'));
});
test('unknown platform, malformed versions and incomplete initial state never silently pass', () => {
  assert.equal(actionBlocked(null, 'prepare-draft'), true);
  const result = checkReadiness(null, { platform: 'other', arch: 'other', node: 'unknown', electron: '45.8.3-beta' });
  assert.equal(result.checks.filter(check => check.status === 'error').length, 4);
});
