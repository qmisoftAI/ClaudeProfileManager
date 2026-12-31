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
let endFails = true, extra = [];
ipcMain.handle('sessions:observe', () => ({ available, observedAt: new Date().toISOString(), processes: [
  { pid: 11, parentPid: 1, name: 'claude.exe', started: '2026-12-30T09:00:00Z' },
  { pid: 12, parentPid: 11, name: 'node.exe', role: 'subprocess', started: '2026-12-30T09:01:00Z' }, ...extra
] }));
const requests = [];
// Synthetic: no process is ended here.
ipcMain.handle('process:prepare-end', (_event, id) => { requests.push(['prepare-end', id]); return { ok: true, value: { id: 'end-plan', rowId: id, name: 'claude.exe', pid: 31, started: '2026-12-30T09:10:00Z', kind: 'desktop', losses: ['Synthetic <b>loss</b>', '1 process started by it may stop too or keep running: node.exe.'] } }; });
ipcMain.handle('process:end', (_event, id) => { requests.push(['end', id]); if (endFails) { endFails = false; return { ok: false, message: 'Synthetic refusal' }; } extra = []; return { ok: true, value: true }; });
ipcMain.handle('accounts:start', (_event, id, folder) => { requests.push(['start', id, folder]); return { ok: true, value: { accountId: id, pid: 11, started: '2026-12-30T09:00:00.5000000Z' } }; });
ipcMain.handle('accounts:check', (_event, id) => { requests.push(['check', id]); return { ok: true, value: { signedIn: false, method: 'none', email: '', organization: '', plan: '', loginEnds: '', folder: '/synthetic' } }; });
ipcMain.handle('accounts:login', (_event, id) => { requests.push(['login', id]); return { ok: true, value: { signedIn: true, method: 'claude.ai', email: 'user@example.com', organization: 'Example', plan: 'pro', loginEnds: '', folder: '/synthetic' } }; });
let desktopActive = 'account:existing', desktopFailed = false;
ipcMain.handle('desktop:view', () => ({ ok: true, value: { supported: true, active: desktopActive, prepared: ['account:existing'] } }));
ipcMain.handle('desktop:restore', () => { const id = 'account:existing'; requests.push(['desktop-restore']); return { ok: true, value: { id: 'plan', accountId: id, version: '1.0', firstUse: true, running: true, force: desktopFailed, processes: [{ pid: 24, name: 'chrome-native-host.exe', started: '2026-12-30T09:07:00Z', kind: 'helper' }, { pid: 21, name: 'claude.exe', started: '2026-12-30T09:00:00Z', kind: 'app' }, { pid: 22, name: 'claude.exe', started: '2026-12-30T09:05:00Z', kind: 'task' }, { pid: 23, name: 'node.exe', started: '2026-12-30T09:06:00Z', kind: 'child' }] } }; });
let desktopFolder = { path: 'C:\\Synthetic\\default', isDefault: true, notes: [] };
ipcMain.handle('desktop:folder', (_event, email, action) => { if (action !== 'show') { requests.push(['desktop-folder', email, action]); desktopFolder = action === 'choose' ? { path: 'D:\\Synthetic\\chosen', isDefault: false, notes: ['Synthetic note'] } : { path: 'C:\\Synthetic\\default', isDefault: true, notes: [] }; } return { ok: true, value: desktopFolder }; });
ipcMain.handle('desktop:open-as', (_event, email) => { requests.push(['desktop-open-as', email]); return { ok: true, value: { first: true } }; });
ipcMain.handle('desktop:running', (_event, emails) => ({ ok: true, value: { normal: true, accounts: emails.map(() => requests.some(r => r[0] === 'desktop-open-as')) } }));
ipcMain.handle('desktop:open-folder', (_event, value) => { requests.push(['desktop-open-folder', ...value]); return { ok: true, value: { folder: 'C:\\Fixture\\project', first: false } }; });
ipcMain.handle('desktop:copy-folder', (_event, folder) => { requests.push(['desktop-copy-folder', folder]); return { ok: true, value: true }; });
ipcMain.handle('locations:list', () => ({ ok: true, value: { platform: 'win32', entries: [
  { id: 'one', accountId: 'account:existing', product: 'desktop', note: 'Your normal Claude Desktop', path: 'C:\\Synthetic\\Claude-Data\\<b>x</b>', files: [{ name: 'config.json', modified: '2026-12-30T10:00:00Z' }] },
  { id: 'two', accountId: null, product: 'desktop', note: 'Synthetic', path: 'C:\\Synthetic\\other', files: [{ name: 'Local State', modified: '2026-12-30T10:00:00Z' }] }] } }));
ipcMain.handle('locations:open', (_event, id) => { requests.push(['locations-open', id]); return { ok: true, value: true }; });
ipcMain.handle('locations:copy', (_event, id) => { requests.push(['locations-copy', id]); return { ok: true, value: true }; });
const emailStore = {}; let emailsFail = false;
ipcMain.handle('accounts:emails', () => ({ ok: true, value: { ...emailStore } }));
ipcMain.handle('accounts:set-email', (_event, [id, email]) => { if (emailsFail) return { ok: false, message: 'Synthetic failure' }; if (email) emailStore[id] = email.toLowerCase(); else delete emailStore[id]; return { ok: true, value: { ...emailStore } }; });
ipcMain.handle('desktop:open', () => { requests.push(['desktop-open']); return { ok: true, value: true }; });
ipcMain.handle('desktop:apply', (_event, plan) => { requests.push(['desktop-apply', plan]); if (!desktopFailed) { desktopFailed = true; return { ok: false, message: 'Claude Desktop is still running: claude.exe (process 21).' }; } desktopActive = 'account:existing'; return { ok: true, value: { active: desktopActive, firstUse: true, restarted: true } }; });
ipcMain.handle('rules:last', () => ({ ok: true, value: requests.some(r => r[0] === 'rules-apply') ? '2026-12-30T10:00:00Z' : null }));
ipcMain.handle('rules:preview', (_event, source, target, kinds) => { requests.push(['rules-preview', source, target, kinds]); return { ok: true, value: { id: 'fixture', unchanged: 1, notices: [{ file: 'Source: rules/linked', message: 'This is a link, so it was left out.' }], items: [
  { id: '0', kind: 'instructions', file: 'CLAUDE.md', action: 'add', text: '- <b>Synthetic</b> rule', note: '', selected: true },
  { id: '1', kind: 'permissions', file: 'allow', action: 'add', text: 'Bash', note: 'Lets Claude run any command without asking.', selected: false }
] } }; });
ipcMain.handle('rules:apply', (_event, id, items) => { requests.push(['rules-apply', id, items]); return { ok: true, value: { files: 1, permissions: 0 } }; });
ipcMain.handle('rules:undo', (_event, target) => { requests.push(['rules-undo', target]); return { ok: true, value: { restored: 1, kept: 0 } }; });
// Compare and merge runs its real code, but only on made-up files in a new temporary folder; the picker is replaced.
const os = require('node:os');
const demo = require('node:fs').mkdtempSync(path.join(os.tmpdir(), 'cpm-ui-compare-'));
const demoFiles = { normal: path.join(demo, 'normal', 'CLAUDE.md'), project: path.join(demo, 'project', 'CLAUDE.md') };
process.env.CLAUDE_CONFIG_DIR = path.dirname(demoFiles.normal);
require('electron').dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path.dirname(demoFiles.project)] });
require(path.join(root, 'dist', 'compare-handlers.js')).registerCompareHandlers({ root: path.join(demo, 'data'), window: () => null, trusted: () => true });
// Creating project settings also runs its real code in a made-up project.
const settingsProject = path.join(demo, 'settings-project');
require(path.join(root, 'dist', 'settings-handlers.js')).registerSettingsHandlers({ data: path.join(demo, 'data'), window: () => null, blocked: () => false, trusted: () => true });
// Projects run their real code too, with a made-up Ollama, sign-in status and VS Code.
const profileProject = path.join(demo, 'profile-project'), codeStarts = []; let signedInEmail = 'other@example.com';
const ollama = require('node:http').createServer((request, response) => { request.resume(); response.end(JSON.stringify(request.url === '/api/tags' ? { models: [{ name: 'fixture-model:9b', size: 6.6e9, details: { parameter_size: '9.7B', quantization_level: 'Q4_K_M' } }, { name: 'fixture-embed:latest', size: 3e8 }] } : request.url === '/api/ps' ? { models: [{ name: 'fixture-agent:7b' }] } : { capabilities: ['completion', 'tools'], model_info: { 'x.context_length': 262144 } })); }).listen(0, '127.0.0.1');
require(path.join(root, 'dist', 'vscode-handlers.js')).registerVscodeHandlers({ data: path.join(demo, 'data'), window: () => null, blocked: () => false, trusted: () => true, status: async () => ({ signedIn: true, email: signedInEmail }), code: { find: async () => 'code', running: async () => true, wait: async () => undefined, start: async (_program, args) => { codeStarts.push(args); } } });
app.whenReady().then(async () => {
  for (const file of Object.values(demoFiles)) await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.mkdir(path.join(demo, 'project', '.git'));
  await fs.writeFile(demoFiles.normal, '# Style\n\n- Use two spaces for indentation\n- Answer briefly\n- <b>Never</b> guess\n\n# Git\n\n- Write small commits\n');
  await fs.writeFile(demoFiles.project, '# Style\n\n- Use four spaces for indentation\n- Answer briefly\n\n# Tests\n\n- Run the tests before a commit\n');
  const window = new BrowserWindow({ show: false, width: 1320, height: 900, webPreferences: { preload: path.join(root, 'dist', 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true } });
  const errors = [];
  window.webContents.on('console-message', (_event, level, message) => { if (level >= 3) errors.push(message); });
  session.defaultSession.setPermissionRequestHandler((_w, _p, callback) => callback(false));
  const js = code => window.webContents.executeJavaScript(code);
  try {
    await session.defaultSession.clearStorageData({ storages: ['localstorage'] });
    await window.loadFile(path.join(root, 'dist', 'ui', 'index.html'));
    await js(`(async () => { for (let i=0;i<100;i++) { if(document.querySelectorAll('.session-row').length===1) return; await new Promise(r=>setTimeout(r,50)); } throw new Error('Rows not loaded'); })()`);
    await js(`(async () => { for (let i=0;i<100;i++) { if(!document.getElementById('health-title').textContent.includes('Checking')) { if(document.getElementById('startup-dialog').open) document.getElementById('startup-dialog').close(); return; } await new Promise(r=>setTimeout(r,50)); } throw new Error('Readiness did not complete'); })()`);
    // The panel and every branch start closed; the heading still says what is running.
    assert.equal(await js(`document.getElementById('process-body').hidden && document.getElementById('toggle-processes').getAttribute('aria-expanded') === 'false'`), true);
    assert.equal(await js(`document.getElementById('process-summary').textContent`), '1 running · account unknown');
    await window.webContents.capturePage(); await fs.mkdir(path.join(root, '.runtime', 'ui-test'), { recursive: true }); await fs.writeFile(path.join(root, '.runtime', 'ui-test', 'processes-closed.png'), (await window.webContents.capturePage()).toPNG());
    await js(`document.getElementById('toggle-processes').click()`); assert.equal(await js(`document.getElementById('process-body').hidden`), false);
    assert.equal(await js(`document.getElementById('end-process').disabled`), true);
    await js(`document.querySelector('.tree-toggle[data-toggle]').click();`);
    await js(`document.querySelectorAll('.session-row')[0].click();`);
    assert.equal(await js(`document.querySelectorAll('.session-row[aria-selected="true"]').length`), 1);
    assert.equal(await js(`document.querySelectorAll('.session-row .badge.running').length`), 2);
    await js(`document.getElementById('process-alias').value='Client work'; document.querySelector('.alias-form').requestSubmit();`);
    assert.equal(await js(`document.querySelector('.session-row .row-name').textContent`), 'Client work');
    await js(`document.getElementById('collapse-tree').click();`);
    assert.equal(await js(`document.querySelectorAll('.session-row').length`), 1);
    await js(`document.querySelector('.tree-toggle[data-toggle]').click();`);
    assert.equal(await js(`document.querySelectorAll('.session-row').length`), 2);
    await js(`document.getElementById('add-account').click(); document.getElementById('account-name').value='UI acceptance account'; document.getElementById('wizard-next').click(); if (document.getElementById('account-email').validity.valid) throw new Error('A missing e-mail was accepted'); document.getElementById('account-email').value='User@Example.com'; document.getElementById('account-email').dispatchEvent(new Event('input')); document.getElementById('wizard-next').click(); document.getElementById('wizard-next').click(); document.getElementById('account-form').requestSubmit(); new Promise(r=>setTimeout(r,300))`);
    assert.equal(await js(`document.querySelectorAll('.session-row').length`), 2);
    assert.equal(await js(`document.querySelectorAll('.account-row').length`), 2);
    assert.equal(await js(`document.querySelector('.account-row[aria-selected="true"] .row-name').textContent`), 'UI acceptance account');
    assert.equal(await js(`document.querySelector('.account-row[aria-selected="true"] .row-name').textContent`), 'UI acceptance account');
    assert.equal(await js(`document.getElementById('running-count').textContent`), '1');
    assert.equal(await js(`document.querySelectorAll('.account-row .badge.running').length`), 1);
    assert.match(await js(`document.querySelectorAll('.account-row')[1].textContent`), /user@example\.com/);
    assert.equal(await js(`document.getElementById('active-account').textContent`), '1');
    assert.equal(await js(`document.querySelectorAll('.session-row .badge.running').length`), 2);
    // Synthetic handlers: this never starts Claude or opens a login.
    const button = text => `Array.from(document.querySelectorAll('#details button')).find(b => b.textContent === '${text}')`;
    await js(`${button('Check sign-in')}.click(); new Promise(r=>setTimeout(r,150))`);
    assert.match(await js(`document.querySelector('.code-section').textContent`), /Claude Code sign-inNot signed in/);
    assert.equal(await js(`${button('Start Claude Code')}.disabled`), true);
    await js(`${button('Sign in')}.click(); new Promise(r=>setTimeout(r,150))`);
    assert.match(await js(`document.querySelector('.code-section').textContent`), /Claude Code sign-inSigned in/);
    assert.match(await js(`document.getElementById('details').textContent`), /user@example.com/);
    assert.equal(await js(`${button('Sign in')}.hidden`), true);
    assert.equal(await js(`Object.values(localStorage).join().includes('user@example.com')`), false);
    await js(`${button('Start Claude Code')}.click(); new Promise(r=>setTimeout(r,300))`);
    assert.deepEqual(requests.map(r => r[0]), ['check', 'login', 'start']);
    assert.match(requests[2][1], /^account:[a-f0-9-]{36}$/);
    assert.equal(await js(`document.querySelector('.session-row .badge.neutral').textContent`), 'user@example.com');
    // Opening Desktop as an account uses the e-mail reported by its sign-in, and only when it is complete.
    assert.equal(await js(`document.getElementById('open-as-email').value`), 'user@example.com');
    await js(`document.getElementById('open-as-email').value='nobody'; document.querySelector('#open-as button[type=submit]').click(); new Promise(r=>setTimeout(r,100))`); assert.deepEqual(Object.values(emailStore), ['user@example.com']);
    await js(`document.querySelectorAll('.open-desktop')[1].click(); new Promise(r=>setTimeout(r,300))`); assert.deepEqual(requests.at(-1), ['desktop-open-as', 'user@example.com']);
    assert.equal(await js(`document.getElementById('active-account').textContent`), '2');
    await js(`document.getElementById('open-as-email').value='user@example.com'; document.getElementById('open-as-email').dispatchEvent(new Event('change')); new Promise(r=>setTimeout(r,200))`);
    const folderButton = text => `Array.from(document.querySelectorAll('#open-as-folder button')).find(b => b.textContent === '${text}')`;
    await js(`${folderButton('Change folder…')}.click(); new Promise(r=>setTimeout(r,300))`); assert.deepEqual(requests.at(-1), ['desktop-folder', 'user@example.com', 'choose']);
    assert.match(await js(`document.getElementById('open-as-folder').textContent`), /D:.Synthetic.chosen.*Synthetic note/);
    await js(`${folderButton('Use the default folder')}.click(); new Promise(r=>setTimeout(r,300))`); assert.deepEqual(requests.at(-1), ['desktop-folder', 'user@example.com', 'default']);
    // Added accounts never offer to exchange the normal Desktop's folder. The way back shows only while the original folder is away.
    assert.equal(await js(`document.getElementById('details').textContent.includes('experimental') || Boolean(${button('Use in Claude Desktop')})`), false);
    assert.match(await js(`document.querySelectorAll('.account-row')[1].textContent`), /Running/);
    await js(`document.querySelectorAll('.account-row')[0].click()`);
    assert.equal(await js(`document.getElementById('original-folder').hidden`), true);
    await js(`document.querySelectorAll('.open-desktop')[0].click(); new Promise(r=>setTimeout(r,200))`); assert.equal(requests.at(-1)[0], 'desktop-open');
    desktopActive = requests[2][1]; await js(`loadDesktop()`);
    assert.equal(await js(`document.getElementById('original-folder').hidden`), false);
    await fs.mkdir(path.join(root, '.runtime', 'ui-test'), { recursive: true });
    await fs.writeFile(path.join(root, '.runtime', 'ui-test', 'original.png'), (await window.webContents.capturePage()).toPNG());
    await js(`${button('Put my original folder back…')}.click(); (async () => { for (let i=0;i<60 && !document.getElementById('desktop-dialog').open;i++) await new Promise(r=>setTimeout(r,50)); await new Promise(r=>setTimeout(r,200)); })()`);
    assert.equal(requests.at(-1)[0], 'desktop-restore');
    assert.match(await js(`document.getElementById('desktop-stops').textContent`), /All Claude Desktop windows.*1 Claude Code task/);
    assert.match(await js(`document.getElementById('desktop-other').textContent`), /node\.exe/);
    await fs.writeFile(path.join(root, '.runtime', 'ui-test', 'desktop.png'), (await window.webContents.capturePage()).toPNG());
    await js(`document.getElementById('desktop-cancel').click(); new Promise(r=>setTimeout(r,100))`);
    assert.equal(requests.some(r => r[0] === 'desktop-apply'), false);
    await js(`${button('Put my original folder back…')}.click(); (async () => { for (let i=0;i<60 && !document.getElementById('desktop-dialog').open;i++) await new Promise(r=>setTimeout(r,50)); await new Promise(r=>setTimeout(r,200)); })()`);
    await js(`document.getElementById('desktop-confirm').click(); (async () => { for (let i=0;i<60 && document.getElementById('desktop-error').hidden;i++) await new Promise(r=>setTimeout(r,50)); await new Promise(r=>setTimeout(r,200)); })()`);
    assert.match(await js(`document.getElementById('desktop-error').textContent`), /still running/);
    assert.equal(await js(`document.getElementById('desktop-confirm').hidden`), true);
    await js(`document.getElementById('desktop-again').click(); new Promise(r=>setTimeout(r,400))`);
    assert.equal(await js(`document.getElementById('desktop-confirm').textContent`), 'Force close and put back');
    await js(`document.getElementById('desktop-confirm').click(); (async () => { for (let i=0;i<60 && document.getElementById('desktop-dialog').open;i++) await new Promise(r=>setTimeout(r,50)); await new Promise(r=>setTimeout(r,200)); })()`);
    assert.deepEqual(requests.at(-1), ['desktop-apply', 'plan']);
    assert.equal(await js(`document.getElementById('original-folder').hidden`), true);
    await js(`document.querySelectorAll('.account-row')[1].click()`);
    // A Desktop window shows the address registered for its folder, and can be ended only after a confirmation.
    extra = [{ pid: 31, parentPid: 1, name: 'claude.exe', role: 'claude', started: '2026-12-30T09:10:00Z', accountId: requests[2][1] }, { pid: 32, parentPid: 31, name: 'claude.exe', role: 'claude', started: '2026-12-30T09:11:00Z' }];
    await js(`refresh()`);
    assert.equal(await js(`document.querySelectorAll('.session-row').length`), 3, 'a new branch starts closed');
    await js(`document.querySelectorAll('.session-row')[2].click()`);
    assert.equal(await js(`document.querySelector('.session-row[aria-selected="true"] .badge.neutral').textContent`), 'user@example.com');
    assert.match(await js(`document.getElementById('details').textContent`), /Registered e-mailuser@example\.com.*Who is signed in there is not visible/);
    await js(`document.getElementById('process-summary').scrollIntoView(); new Promise(r=>setTimeout(r,300))`); await window.webContents.capturePage(); await js(`new Promise(r=>setTimeout(r,200))`); await fs.writeFile(path.join(root, '.runtime', 'ui-test', 'processes-open.png'), (await window.webContents.capturePage()).toPNG());
    const endDialog = `document.getElementById('end-process').click(); new Promise(r=>setTimeout(r,250))`;
    await js(endDialog); assert.deepEqual(requests.at(-1), ['prepare-end', 'process:31:2026-12-30T09:10:00Z']);
    assert.match(await js(`document.getElementById('end-target').textContent`), /process 31.*Opened for: user@example\.com/); assert.equal(await js(`document.querySelectorAll('#end-losses b').length`), 0);
    await window.webContents.capturePage(); await fs.writeFile(path.join(root, '.runtime', 'ui-test', 'end-process.png'), (await window.webContents.capturePage()).toPNG());
    await js(`document.getElementById('end-cancel').click(); new Promise(r=>setTimeout(r,100))`); assert.equal(requests.some(r => r[0] === 'end'), false);
    await js(endDialog); await js(`document.getElementById('end-confirm').click(); new Promise(r=>setTimeout(r,250))`);
    assert.equal(await js(`document.getElementById('end-error').textContent`), 'Synthetic refusal'); assert.equal(await js(`document.getElementById('end-confirm').hidden`), true);
    await js(`document.getElementById('end-cancel').click(); new Promise(r=>setTimeout(r,100))`);
    await js(endDialog); await js(`document.getElementById('end-confirm').click(); new Promise(r=>setTimeout(r,400))`);
    assert.deepEqual(requests.at(-1), ['end', 'end-plan']); assert.equal(await js(`document.getElementById('end-dialog').open`), false);
    assert.equal(await js(`document.querySelectorAll('.session-row').length`), 2); assert.equal(await js(`document.getElementById('end-process').disabled`), true);
    assert.equal(await js(`Object.values(localStorage).join().includes('user@example.com')`), false);
    // A working folder is optional, chosen in the system dialog and remembered per account.
    const folderClick = index => js(`document.querySelectorAll('.open-folder')[${index}].click(); new Promise(r=>setTimeout(r,300))`);
    await folderClick(0); assert.deepEqual(requests.at(-1), ['desktop-open-folder', '', '']);
    await folderClick(1); assert.deepEqual(requests.at(-1), ['desktop-open-folder', 'user@example.com', '']); await folderClick(1); assert.deepEqual(requests.at(-1), ['desktop-open-folder', 'user@example.com', 'C:\\Fixture\\project']);
    await js(`document.querySelector('#work-folder button').click(); new Promise(r=>setTimeout(r,200))`); assert.deepEqual(requests.at(-1), ['desktop-copy-folder', 'C:\\Fixture\\project']);
    await window.webContents.capturePage(); await fs.writeFile(path.join(root, '.runtime', 'ui-test', 'folder.png'), (await window.webContents.capturePage()).toPNG());
    // Login locations: every account is listed, and the page asks by id, never by path.
    await js(`document.getElementById('show-locations').click(); new Promise(r=>setTimeout(r,400))`);
    assert.equal(await js(`document.getElementById('locations-dialog').open`), true); assert.equal(await js(`document.querySelectorAll('#locations-list b').length`), 0);
    assert.match(await js(`document.getElementById('locations-list').textContent`), /Existing login.*config\.json \(changed.*UI acceptance account.*No stored login found.*No account in your list/);
    await js(`document.querySelectorAll('.location-link')[1].click(); new Promise(r=>setTimeout(r,150))`); assert.deepEqual(requests.at(-1), ['locations-open', 'two']);
    await js(`document.querySelector('.location .secondary').click(); new Promise(r=>setTimeout(r,150))`); assert.deepEqual(requests.at(-1), ['locations-copy', 'one']);
    await window.webContents.capturePage(); await fs.writeFile(path.join(root, '.runtime', 'ui-test', 'locations.png'), (await window.webContents.capturePage()).toPNG());
    await js(`document.getElementById('locations-close').click()`);
    // An address can be forgotten and entered again, for the existing login too.
    await js(`${button('Forget e-mail')}.click(); new Promise(r=>setTimeout(r,200))`); assert.deepEqual(emailStore, {});
    await js(`document.getElementById('open-as-email').value='user@example.com'; document.querySelector('#open-as button[type=submit]').click(); new Promise(r=>setTimeout(r,200))`); assert.deepEqual(Object.values(emailStore), ['user@example.com']);
    if (await js(`Boolean(${button('Remove account')})`)) await js(`${button('Remove account')}.click()`);
    assert.match(await js(`document.getElementById('details').textContent`), /login folder on this computer.*\/logout/);
    assert.equal(await js(`document.querySelectorAll('.account-row').length`), 2);
    await js(`document.querySelectorAll('.account-row')[0].click()`);
    assert.equal(await js(`${button('Start Claude Code')} === undefined && ${button('Sign in')} === undefined`), true);
    assert.equal(requests.some(r => r[1] === 'account:existing'), false);
    await js(`${button('Check sign-in')}.click(); new Promise(r=>setTimeout(r,150))`);
    assert.deepEqual(requests.at(-1), ['check', 'account:existing']);
    await js(`document.querySelectorAll('.account-row')[1].click()`);
    await js(`document.getElementById('add-account').click();`);
    assert.equal(await js(`document.getElementById('saved-security-summary').hidden`), false);
    await js(`document.getElementById('cancel-dialog').click();`);
    await js(`document.getElementById('search').value='does not exist'; document.getElementById('search').dispatchEvent(new Event('input'));`);
    assert.equal(await js(`document.getElementById('empty-title').textContent`), 'No matching processes');
    await js(`document.getElementById('search').value=''; document.getElementById('search').dispatchEvent(new Event('input'));`);
    await js(`document.querySelectorAll('.session-row')[0].click();`);
    assert.equal(await js(`document.querySelector('.account-row[aria-selected="true"] .row-name').textContent`), 'UI acceptance account');
    available = false;
    await js(`document.getElementById('refresh').click();`);
    await js(`new Promise(r=>setTimeout(r,100))`);
    assert.equal(await js(`document.querySelectorAll('.session-row .badge.running').length`), 0);
    assert.equal(await js(`document.querySelectorAll('.session-row .badge.unknown').length`), 2);
    // Rule sync against synthetic handlers: no rule file is read or written.
    await js(`document.getElementById('nav-rules').click(); new Promise(r=>setTimeout(r,100))`);
    assert.deepEqual(await js(`['rules-source','rules-target'].map(id => Array.from(document.getElementById(id).options, o => o.textContent))`), [['Existing login', 'UI acceptance account'], ['UI acceptance account']]);
    assert.deepEqual(await js(`Array.from(document.querySelectorAll('.rules-kinds input'), i => i.checked)`), [true, true, false]);
    await js(`document.querySelectorAll('.rules-kinds input')[2].click(); document.getElementById('rules-preview').click(); new Promise(r=>setTimeout(r,150))`);
    assert.deepEqual(requests.at(-1).slice(0, 2), ['rules-preview', 'account:existing']); assert.deepEqual(requests.at(-1)[3], ['instructions', 'rules', 'permissions']);
    assert.equal(await js(`document.querySelector('#rules-items pre').textContent`), '- <b>Synthetic</b> rule');
    await fs.mkdir(path.join(root, '.runtime', 'ui-test'), { recursive: true });
    await fs.writeFile(path.join(root, '.runtime', 'ui-test', 'rules.png'), (await window.webContents.capturePage()).toPNG());
    await js(`document.getElementById('rules-apply').click(); new Promise(r=>setTimeout(r,150))`);
    assert.deepEqual(requests.at(-1), ['rules-apply', 'fixture', ['0']]); assert.equal(await js(`document.getElementById('rules-undo').hidden`), false);
    await js(`document.getElementById('rules-undo').click(); new Promise(r=>setTimeout(r,150))`);
    assert.equal(requests.at(-1)[0], 'rules-undo'); assert.equal(await js(`Object.values(localStorage).join().includes('Synthetic')`), false);
    // Compare and merge, from the picker to the written file and back.
    const wait = 'new Promise(r=>setTimeout(r,250))';
    await js(`document.getElementById('compare-start').click(); ${wait}`);
    assert.equal(await js(`document.getElementById('compare-dialog').open`), true);
    assert.deepEqual(await js(`Array.from(document.querySelectorAll('.compare-line'), l => l.dataset.kind)`), ['same', 'changed', 'same', 'left', 'left', 'right']);
    const choose = (line, choice) => js(`document.querySelectorAll('.compare-line')[${line}].querySelector('[data-choice="${choice}"]').click(); ${wait}`);
    await choose(1, 'both'); await choose(3, 'left'); await choose(5, 'left');
    assert.equal(await js(`document.querySelector('#compare-result pre').textContent`), '# Style\n\n- Use two spaces for indentation\n- Use four spaces for indentation\n- Answer briefly\n- <b>Never</b> guess\n');
    assert.equal(await js(`document.getElementById('compare-review').disabled`), true);
    await js(`document.getElementById('compare-write-right').click()`);
    // A pending result cannot be reviewed, and only the result shown last can be saved.
    assert.equal(await js(`document.querySelectorAll('.compare-line')[4].querySelector('[data-choice="left"]').click(); document.getElementById('compare-review').disabled`), true);
    await js(wait); await choose(4, 'leave'); assert.equal(await js(`document.getElementById('compare-review').disabled`), false);
    assert.equal(await js(`window.ruleCompare.save('another-result', ['right'], true).then(r => r.ok)`), false); assert.doesNotMatch(await fs.readFile(demoFiles.project, 'utf8'), /two spaces/);
    await fs.writeFile(path.join(root, '.runtime', 'ui-test', 'compare.png'), (await window.webContents.capturePage()).toPNG());
    await js(`document.getElementById('compare-review').click()`);
    assert.equal(await js(`document.getElementById('compare-save').disabled`), true);
    const untouched = await fs.readFile(demoFiles.project, 'utf8');
    await js(`document.getElementById('compare-consent').click()`);
    assert.equal(await js(`document.getElementById('compare-save').disabled`), false); assert.equal(await fs.readFile(demoFiles.project, 'utf8'), untouched);
    await js(`document.getElementById('compare-save').click(); ${wait}`);
    assert.equal(await js(`document.getElementById('compare-dialog').open`), false); assert.match(await fs.readFile(demoFiles.project, 'utf8'), /two spaces[^]*four spaces[^]*guess\n$/); assert.doesNotMatch(await fs.readFile(demoFiles.normal, 'utf8'), /four/);
    await js(`document.getElementById('compare-undo').click(); ${wait}`);
    assert.equal(await fs.readFile(demoFiles.project, 'utf8'), untouched); assert.equal(await js(`document.getElementById('compare-undo').hidden`), true);
    // Choices are not lost by a single Escape or click.
    await js(`document.getElementById('compare-start').click(); ${wait}`); await choose(1, 'left');
    const closeButton = `document.querySelector('#compare-dialog [aria-label="Close comparison"]').click()`;
    await js(`document.getElementById('compare-dialog').dispatchEvent(new Event('close'))`); // A late close event of the earlier dialog.
    await js(closeButton); assert.equal(await js(`document.getElementById('compare-dialog').open`), true); await js(closeButton); assert.equal(await js(`document.getElementById('compare-dialog').open`), false);
    assert.equal(await js(`Object.values(localStorage).join().includes('spaces')`), false);
    // Missing project settings: nothing is written before the confirmation, and unticking the personal file leaves out its ignore file.
    await fs.mkdir(settingsProject); const pickCompare = require('electron').dialog.showOpenDialog;
    require('electron').dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [settingsProject] });
    await js(`document.getElementById('nav-diagnostics').click(); document.getElementById('choose-settings').click(); ${wait}`);
    assert.equal(await js(`document.getElementById('settings-create').hidden`), false);
    await js(`document.getElementById('settings-create').click(); ${wait}`);
    assert.equal(await js(`document.getElementById('settings-create-dialog').open`), true);
    assert.match(await js(`document.getElementById('settings-create-folder').textContent`), /settings-project$/);
    const settingBoxes = () => js(`Array.from(document.querySelectorAll('#settings-create-items input'), i => i.checked)`);
    assert.deepEqual(await settingBoxes(), [true, true, true]); assert.deepEqual(await fs.readdir(settingsProject), []);
    await window.webContents.capturePage(); await fs.writeFile(path.join(root, '.runtime', 'ui-test', 'settings-create.png'), (await window.webContents.capturePage()).toPNG());
    await js(`document.querySelectorAll('#settings-create-items input')[1].click()`); assert.deepEqual(await settingBoxes(), [true, false, false]);
    await js(`document.getElementById('settings-create-cancel').click(); document.getElementById('settings-create').click(); ${wait}`); assert.deepEqual(await fs.readdir(settingsProject), []);
    await js(`document.getElementById('settings-create-confirm').click(); ${wait}`);
    assert.deepEqual((await fs.readdir(path.join(settingsProject, '.claude'))).sort(), ['.gitignore', 'settings.json', 'settings.local.json']);
    assert.match(await js(`document.getElementById('settings-status').textContent`), /^Created: /); assert.equal(await js(`document.getElementById('settings-create').hidden`), true);
    await js(`document.getElementById('settings-preview').scrollIntoView()`); await window.webContents.capturePage(); await fs.writeFile(path.join(root, '.runtime', 'ui-test', 'settings-done.png'), (await window.webContents.capturePage()).toPNG());
    // A project: set up with a local model, remembered after a restart, and opened only after a warning if the account differs.
    const shot = async name => { await window.webContents.capturePage(); await fs.writeFile(path.join(root, '.runtime', 'ui-test', name), (await window.webContents.capturePage()).toPNG()); };
    await fs.mkdir(profileProject); await fs.writeFile(path.join(profileProject, 'CLAUDE.md'), '# Rules'); await fs.mkdir(path.join(demo, 'data'), { recursive: true });
    await fs.writeFile(path.join(demo, 'data', 'account-emails.json'), JSON.stringify({ version: 1, emails: { 'account:existing': 'user@example.com' } }));
    require('electron').dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [profileProject] });
    await js(`activateAccount('account:existing'); document.getElementById('nav-projects').click(); document.getElementById('add-project').click(); ${wait}`);
    assert.equal(await js(`document.getElementById('project-dialog').open`), true); assert.equal(await js(`document.querySelectorAll('#project-items input').length`), 4);
    await js(`document.getElementById('project-address').value = '127.0.0.1:${ollama.address().port}'; document.querySelector('input[name="project-model"][value="local"]').click(); ${wait}`);
    assert.equal(await js(`document.querySelectorAll('#project-model-list input').length`), 2); assert.equal(await js(`document.getElementById('project-confirm').disabled`), true);
    await js(`document.querySelector('#project-model-list input[value="fixture-model:9b"]').click(); ${wait}`);
    assert.match(await js(`document.getElementById('project-warnings').textContent`), /fixture-agent:7b/); assert.equal(await js(`document.getElementById('project-context').value`), '65536');
    assert.deepEqual(await fs.readdir(profileProject), ['CLAUDE.md']); await shot('project-setup.png');
    await js(`document.getElementById('project-dialog').scrollTop = 9999`); await shot('project-setup-end.png');
    await js(`document.getElementById('project-confirm').click(); ${wait}`);
    assert.match(await js(`document.querySelector('.project-card').textContent`), /fixture-model:9b · local, not Claude/); assert.deepEqual((await fs.readdir(profileProject)).sort(), ['.claude', '.vscode', 'CLAUDE.md']);
    await js(`document.querySelector('.project-open').click(); ${wait}`); assert.deepEqual(codeStarts, [['--new-window', profileProject]]);
    await js(`document.querySelector('.project-setup').click(); ${wait}`); assert.equal(await js(`document.querySelector('#project-model-list input:checked').value`), 'fixture-model:9b');
    await js(`document.querySelector('input[name="project-model"][value="claude"]').click(); ${wait}`); await js(`document.getElementById('project-confirm').click(); ${wait}`);
    await js(`document.querySelector('.project-open').click(); ${wait}`);
    assert.match(await js(`document.getElementById('mismatch-text').textContent`), /expects user@example\.com, but other@example\.com/); assert.equal(codeStarts.length, 1); await shot('project-mismatch.png');
    await js(`document.getElementById('mismatch-cancel').click()`); assert.equal(codeStarts.length, 1);
    signedInEmail = 'user@example.com'; await js(`document.querySelector('.project-open').click(); ${wait}`); assert.equal(codeStarts.length, 2); await shot('projects.png');
    await js(`activateAccount(accounts[0].id); document.getElementById('nav-accounts').click()`); await fs.rm(path.join(demo, 'data', 'account-emails.json')); ollama.closeAllConnections(); ollama.close();
    require('electron').dialog.showOpenDialog = pickCompare;
    // The active account survives a restart, and drafts from earlier versions reload as accounts.
    await window.loadFile(path.join(root, 'dist', 'ui', 'index.html'));
    assert.equal(await js(`document.querySelector('.account-row[aria-selected="true"] .row-name').textContent`), 'UI acceptance account');
    await js(`document.querySelectorAll('.account-row')[0].click()`);
    await js(`new Promise(r=>setTimeout(r,500)).then(() => document.getElementById('startup-dialog').close())`);
    assert.equal(await js(`document.getElementById('active-account').textContent`), '2'); assert.match(await js(`document.querySelectorAll('.account-row')[1].textContent`), /user@example\.com/);
    await js(`document.querySelectorAll('.account-row')[1].click(); new Promise(r=>setTimeout(r,500))`); await window.webContents.capturePage();
    await fs.writeFile(path.join(root, '.runtime', 'ui-test', 'accounts.png'), (await window.webContents.capturePage()).toPNG());
    await js(`document.querySelectorAll('.account-row')[0].click()`);
    // Removing waits for the address: if that fails, the account stays. While another action runs, nothing can be removed.
    await js(`document.querySelectorAll('.account-row')[1].click(); accountBusy = true; render()`); assert.equal(await js(`document.querySelector('.remove-account').disabled`), true); await js(`accountBusy = false; render()`);
    const removeAccount = `document.querySelector('.remove-account').click(); document.querySelector('.remove-account').click(); new Promise(r=>setTimeout(r,300))`;
    emailsFail = true; await js(removeAccount); assert.equal(await js(`document.querySelectorAll('.account-row').length`), 2); emailsFail = false;
    await js(`if (document.querySelector('.remove-account').textContent === 'Remove account') document.querySelector('.remove-account').click(); document.querySelector('.remove-account').click(); new Promise(r=>setTimeout(r,300))`);
    assert.equal(await js(`document.querySelectorAll('.account-row').length`), 1); assert.deepEqual(emailStore, {});
    emailStore['account:00000000-0000-4000-8000-000000000009'] = 'left@example.com';
    await js(`localStorage.removeItem('cpm.accounts.v1'); localStorage.setItem('cpm.session-drafts.v1', JSON.stringify({ version: 1, drafts: [{ id: 'draft:' + crypto.randomUUID(), name: 'Earlier draft', directory: '', color: 'violet', createdAt: '2026-12-30T09:00:00Z' }] }))`);
    await window.loadFile(path.join(root, 'dist', 'ui', 'index.html'));
    assert.deepEqual(await js(`Array.from(document.querySelectorAll('.account-row .row-name'), row => row.textContent)`), ['Existing login', 'Earlier draft']);
    await js(`new Promise(r=>setTimeout(r,300))`); assert.deepEqual(emailStore, {}, 'an address without an account is cleared at startup');
    await js(`new Promise(r=>setTimeout(r,400)).then(() => { if(document.getElementById('startup-dialog').open) document.getElementById('startup-dialog').close(); })`);
    assert.equal(errors.length, 0, errors.join('\n'));
    await fs.mkdir(path.join(root, '.runtime', 'ui-test'), { recursive: true });
    await fs.writeFile(path.join(root, '.runtime', 'ui-test', 'sessions.png'), (await window.webContents.capturePage()).toPNG());
    console.log('UI acceptance passed: selection, adding and activating an account, draft migration, filtering, and stale-status handling.');
    await js(`localStorage.clear()`);
    await fs.rm(demo, { recursive: true, force: true }); window.destroy(); app.exit(0);
  } catch (error) { console.error(error); await fs.rm(demo, { recursive: true, force: true }); window.destroy(); app.exit(1); }
});
setTimeout(() => { console.error('UI test timed out'); app.exit(1); }, 40000).unref();
