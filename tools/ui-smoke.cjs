// Isolated renderer acceptance test: synthetic process fixtures never appear in the real workspace.
const { app, BrowserWindow, ipcMain, session } = require('electron');
const path = require('node:path');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const root = path.resolve(__dirname, '..');
app.setPath('userData', path.join(root, '.runtime', 'ui-test'));
app.setPath('sessionData', path.join(root, '.runtime', 'ui-test', 'session'));
app.disableHardwareAcceleration();
let available = true;
ipcMain.handle('system:check', () => ({ checkedAt: new Date().toISOString(), overrideActive: false, checks: [{ id: 'test-fixture', label: 'Synthetic readiness fixture', status: 'pass', detail: 'Renderer test only; not a runtime security assessment.', blocks: [] }] }));
ipcMain.handle('sessions:observe', () => ({ available, observedAt: new Date().toISOString(), processes: [
  { pid: 11, parentPid: 1, name: 'claude.exe', started: '2026-12-30T09:00:00Z' },
  { pid: 12, parentPid: 11, name: 'node.exe', role: 'subprocess', started: '2026-12-30T09:01:00Z' }
] }));
app.whenReady().then(async () => {
  const window = new BrowserWindow({ show: false, width: 1320, height: 900, webPreferences: { preload: path.join(root, 'dist', 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true } });
  const errors = [];
  window.webContents.on('console-message', (_event, level, message) => { if (level >= 3) errors.push(message); });
  session.defaultSession.setPermissionRequestHandler((_w, _p, callback) => callback(false));
  const js = code => window.webContents.executeJavaScript(code);
  try {
    await session.defaultSession.clearStorageData({ storages: ['localstorage'] });
    await window.loadFile(path.join(root, 'dist', 'ui', 'index.html'));
    await js(`(async () => { for (let i=0;i<100;i++) { if(document.querySelectorAll('.session-row').length===2) return; await new Promise(r=>setTimeout(r,50)); } throw new Error('Rows not loaded'); })()`);
    await js(`(async () => { for (let i=0;i<100;i++) { if(!document.getElementById('health-title').textContent.includes('Checking')) { if(document.getElementById('startup-dialog').open) document.getElementById('startup-dialog').close(); return; } await new Promise(r=>setTimeout(r,50)); } throw new Error('Readiness did not complete'); })()`);
    await js(`localStorage.removeItem('cpm.session-drafts.v1'); document.querySelectorAll('.session-row')[0].click();`);
    assert.equal(await js(`document.querySelectorAll('.session-row[aria-selected="true"]').length`), 1);
    assert.equal(await js(`document.querySelectorAll('.badge.running').length`), 2);
    await js(`document.getElementById('process-alias').value='Client work'; document.querySelector('.alias-form').requestSubmit();`);
    assert.equal(await js(`document.querySelector('.session-row .row-name').textContent`), 'Client work');
    await js(`document.getElementById('collapse-tree').click();`);
    assert.equal(await js(`document.querySelectorAll('.session-row').length`), 1);
    await js(`document.querySelector('.tree-toggle[data-toggle]').click();`);
    assert.equal(await js(`document.querySelectorAll('.session-row').length`), 2);
    await js(`document.getElementById('new-session').click(); document.getElementById('session-name').value='UI acceptance draft'; document.getElementById('wizard-next').click(); document.getElementById('wizard-next').click(); document.getElementById('session-form').requestSubmit();`);
    assert.equal(await js(`document.querySelectorAll('.session-row').length`), 3);
    assert.equal(await js(`document.querySelector('.session-row[aria-selected="true"] .row-name').textContent`), 'UI acceptance draft');
    assert.equal(await js(`document.querySelectorAll('.badge.running').length`), 2);
    assert.equal(await js(`document.querySelector('#details button:disabled').textContent`), 'Launch not enabled');
    await js(`document.getElementById('new-session').click();`);
    assert.equal(await js(`document.getElementById('saved-security-summary').hidden`), false);
    await js(`document.getElementById('cancel-dialog').click();`);
    await js(`document.getElementById('search').value='does not exist'; document.getElementById('search').dispatchEvent(new Event('input'));`);
    assert.equal(await js(`document.getElementById('empty-title').textContent`), 'No matching sessions');
    await js(`document.getElementById('search').value=''; document.getElementById('search').dispatchEvent(new Event('input'));`);
    await js(`document.querySelectorAll('.session-row')[0].click();`);
    available = false;
    await js(`document.getElementById('refresh').click();`);
    await js(`new Promise(r=>setTimeout(r,100))`);
    assert.equal(await js(`document.querySelectorAll('.badge.running').length`), 0);
    assert.equal(await js(`document.querySelectorAll('.badge.unknown').length`), 2);
    assert.equal(errors.length, 0, errors.join('\n'));
    await fs.mkdir(path.join(root, '.runtime', 'ui-test'), { recursive: true });
    await fs.writeFile(path.join(root, '.runtime', 'ui-test', 'sessions.png'), (await window.webContents.capturePage()).toPNG());
    console.log('UI acceptance passed: selection, persistent draft creation, filtering, and stale-status handling.');
    await js(`localStorage.removeItem('cpm.session-drafts.v1')`);
    window.destroy(); app.exit(0);
  } catch (error) { console.error(error); window.destroy(); app.exit(1); }
});
setTimeout(() => { console.error('UI test timed out'); app.exit(1); }, 20000).unref();
