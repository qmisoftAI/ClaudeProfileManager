import { app, BrowserWindow, ipcMain, session, dialog } from 'electron';
import path from 'node:path';
import { mkdir, writeFile, lstat } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { collectDiagnostics, readable } from './diagnostics';
import { sanitize } from './sanitize';
import type { Report } from './model';
import { liveSnapshot } from './live-sessions';
import { inspectProjectSettings } from './settings-preview';
import { checkReadiness, actionBlocked, type ReadinessResult } from './readiness';

const root = path.resolve(__dirname, '..');
// Electron's own cache and session data stay in the project as requested.
app.setPath('userData', path.join(root, '.runtime'));
app.setPath('sessionData', path.join(root, '.runtime', 'session'));
app.setAppLogsPath(path.join(root, '.runtime', 'logs'));
app.disableHardwareAcceleration();
let window: BrowserWindow;
let latest: Report | undefined;
let pending: Promise<Report> | undefined;
let choosingFolder = false;
let readiness: ReadinessResult | null = null;
const page = pathToFileURL(path.join(__dirname, 'ui', 'index.html')).href;
function getReport(): Promise<Report> {
  pending ??= collectDiagnostics().then(sanitize).finally(() => { pending = undefined; });
  return pending;
}

app.whenReady().then(() => {
  session.defaultSession.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
  session.defaultSession.setPermissionCheckHandler(() => false);
  session.defaultSession.webRequest.onBeforeRequest((details, callback) => callback({ cancel: !details.url.startsWith(pathToFileURL(path.join(__dirname, 'ui')).href + '/') }));
  window = new BrowserWindow({ width: 1320, height: 880, minWidth: 800, minHeight: 600, backgroundColor: '#101216', title: 'ClaudeProfileManager', webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true } });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', event => event.preventDefault());
  window.webContents.on('will-attach-webview', event => event.preventDefault());
  ipcMain.handle('diagnostics:collect', async event => {
    if (event.sender !== window.webContents || event.senderFrame !== window.webContents.mainFrame || event.senderFrame.url !== page) throw new Error('Untrusted sender');
    latest = await getReport();
    return latest;
  });
  ipcMain.handle('sessions:observe', async event => {
    if (event.sender !== window.webContents || event.senderFrame !== window.webContents.mainFrame || event.senderFrame.url !== page) throw new Error('Untrusted sender');
    return liveSnapshot(await getReport());
  });
  ipcMain.handle('settings:choose', async event => {
    if (event.sender !== window.webContents || event.senderFrame !== window.webContents.mainFrame || event.senderFrame.url !== page) throw new Error('Untrusted sender');
    if (actionBlocked(readiness, 'inspect-settings')) throw new Error('Readiness checks require review or an explicit override.');
    if (choosingFolder) return null;
    choosingFolder = true;
    try {
      const selected = await dialog.showOpenDialog(window, { title: 'Choose a project folder for a read-only Claude settings preview', properties: ['openDirectory'] });
      if (selected.canceled || !selected.filePaths[0]) return null;
      return await inspectProjectSettings(selected.filePaths[0]);
    } finally { choosingFolder = false; }
  });
  ipcMain.handle('system:check', async event => {
    if (event.sender !== window.webContents || event.senderFrame !== window.webContents.mainFrame || event.senderFrame.url !== page) throw new Error('Untrusted sender');
    let report: Report | null = null;
    try { report = await getReport(); } catch { /* Surface discovery failure, never abort startup. */ }
    readiness = checkReadiness(report, { platform: process.platform, arch: process.arch, node: process.versions.node, electron: process.versions.electron || 'unknown' });
    return readiness;
  });
  ipcMain.handle('system:override', (event, acknowledge: unknown) => {
    if (event.sender !== window.webContents || event.senderFrame !== window.webContents.mainFrame || event.senderFrame.url !== page) throw new Error('Untrusted sender');
    if (!readiness || acknowledge !== true) throw new Error('Explicit acknowledgement required.');
    readiness.overrideActive = true;
    return readiness;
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
