import { app, BrowserWindow, ipcMain, session } from 'electron';
import path from 'node:path';
import { mkdir, writeFile, lstat } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { collectDiagnostics, readable } from './diagnostics';
import { sanitize } from './sanitize';
import type { Report } from './model';

const root = path.resolve(__dirname, '..');
// Electron's own cache and session data stay in the project as requested.
app.setPath('userData', path.join(root, '.runtime'));
app.setPath('sessionData', path.join(root, '.runtime', 'session'));
app.setAppLogsPath(path.join(root, '.runtime', 'logs'));
app.disableHardwareAcceleration();
let window: BrowserWindow;
let latest: Report | undefined;
let pending: Promise<Report> | undefined;
const page = pathToFileURL(path.join(__dirname, 'ui', 'index.html')).href;

app.whenReady().then(() => {
  session.defaultSession.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
  session.defaultSession.setPermissionCheckHandler(() => false);
  session.defaultSession.webRequest.onBeforeRequest((details, callback) => callback({ cancel: !details.url.startsWith(pathToFileURL(path.join(__dirname, 'ui')).href + '/') }));
  window = new BrowserWindow({ width: 1100, height: 800, minWidth: 720, minHeight: 500, backgroundColor: '#111827', title: 'ClaudeProfileManager — Diagnostics', webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true } });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', event => event.preventDefault());
  window.webContents.on('will-attach-webview', event => event.preventDefault());
  ipcMain.handle('diagnostics:collect', async event => {
    if (event.sender !== window.webContents || event.senderFrame !== window.webContents.mainFrame || event.senderFrame.url !== page) throw new Error('Untrusted sender');
    pending ??= collectDiagnostics().then(sanitize).then(report => { latest = report; return report; }).finally(() => { pending = undefined; });
    return pending;
  });
  ipcMain.handle('diagnostics:export', async (event, format: unknown) => {
    if (event.sender !== window.webContents || event.senderFrame !== window.webContents.mainFrame || event.senderFrame.url !== page) throw new Error('Untrusted sender');
    if (!latest || (format !== 'json' && format !== 'txt')) throw new Error('Collect diagnostics first');
    // Fixed destination only. Refuse linked report directories; never accept renderer paths.
    const directory = path.join(root, 'reports');
    await mkdir(directory, { recursive: true });
    if ((await lstat(directory)).isSymbolicLink()) throw new Error('Linked report directory refused');
    const name = `diagnostics-${Date.now()}.${format}`;
    await writeFile(path.join(directory, name), format === 'json' ? JSON.stringify(latest, null, 2) : readable(latest), { flag: 'wx', mode: 0o600 });
    return `reports/${name}`;
  });
  void window.loadURL(page);
});
app.on('window-all-closed', () => app.quit());
