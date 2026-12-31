import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

test('Windows collector excludes command lines, auth content reads and process mutation', async () => {
  const source = await readFile(path.join(process.cwd(), 'tools/collect-windows.ps1'), 'utf8');
  assert.doesNotMatch(source, /Get-Content|Stop-Process|Start-Process|Set-Item|Remove-Item|CommandLine|Invoke-Expression/i);
  assert.match(source, /-Property ProcessId,ParentProcessId,Name,CreationDate/);
});
test('renderer has no generic IPC, filesystem or process bridge', async () => {
  const source = await readFile(path.join(process.cwd(), 'src/preload.ts'), 'utf8');
  assert.equal((source.match(/ipcRenderer.invoke/g) || []).length, 37);
  assert.match(source, /sessions:observe/);
  assert.doesNotMatch(source, /send:|execute:|readFile:|writeFile:|spawn:/);
  const main = await readFile(path.join(process.cwd(), 'src/main.ts'), 'utf8');
  assert.match(main, /nodeIntegration: false/); assert.match(main, /sandbox: true/);
  assert.match(main, /contextIsolation: true/); assert.match(main, /senderFrame !== window.webContents.mainFrame/);
});
test('interface states independence, the account rules and the unsupported Desktop windows', async () => {
  const page = await readFile(path.join(process.cwd(), 'src/ui/index.html'), 'utf8');
  assert.match(page, /independence-note[^<]*">SmallTeamDesk is an independent app\. It is not made, endorsed or supported by Anthropic/);
  assert.match(page, /id="account-terms"[\s\S]*?do not allow sharing a login[\s\S]*?not meant for getting around usage limits/);
  assert.match(page, /Separate Claude Desktop windows \(Windows only\) are experimental and not supported by Anthropic/);
  assert.doesNotMatch(page, /Protected by design|PHASE \d/i);
});
