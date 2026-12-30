import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { AccountEmails } from '../account-emails';

const first = 'account:00000000-0000-4000-8000-000000000001', second = 'account:00000000-0000-4000-8000-000000000002';
test('an e-mail registers one account, survives a restart and is refused twice', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'cpm-emails-'));
  try {
    const emails = new AccountEmails(root);
    assert.deepEqual(await emails.all(), {});
    await Promise.all([emails.set(first, ' Name@Example.com '), emails.set('account:existing', 'usual@example.com')]);
    assert.deepEqual(await new AccountEmails(root).all(), { [first]: 'name@example.com', 'account:existing': 'usual@example.com' });
    await assert.rejects(emails.set(second, 'NAME@example.com'), /already has/); await assert.rejects(emails.set(second, 'usual@example.com'), /already has/);
    await emails.set(first, 'name@example.com');
    for (const bad of ['name', 'a b@example.com', 'name@example', undefined]) await assert.rejects(emails.set(second, bad), /complete e-mail/);
    await assert.rejects(emails.set('../elsewhere', 'other@example.com'));
    await emails.set(first, ''); await emails.set(second, 'name@example.com');
    assert.deepEqual(Object.keys(JSON.parse(await readFile(path.join(root, 'account-emails.json'), 'utf8'))), ['version', 'emails']);
    await writeFile(path.join(root, 'account-emails.json'), 'broken'); await assert.rejects(emails.set(first, 'new@example.com'), /not readable/);
    assert.equal(await readFile(path.join(root, 'account-emails.json'), 'utf8'), 'broken');
  } finally { await rm(root, { recursive: true, force: true }); }
});
