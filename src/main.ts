import { app, BrowserWindow, ipcMain, session } from 'electron';
import path from 'node:path';
import { mkdir, writeFile, lstat } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { collectDiagnostics, readable } from './diagnostics';
import { sanitize } from './sanitize';
import type { Report } from './model';
import { checkReadiness, actionBlocked, type ReadinessResult } from './readiness';
import { dataRoot, moveLegacyStorage } from './launcher';
import { registerAccountHandlers, registerDesktopHandlers } from './account-handlers';
import { registerRulesHandlers } from './rules-handlers';
import { registerCompareHandlers } from './compare-handlers';
import { registerSettingsHandlers } from './settings-handlers';
import { registerVscodeHandlers } from './vscode-handlers';
import { registerInstanceHandlers } from './instance-handlers';

const root = path.resolve(__dirname, '..');
// Account data (the account list and each account's login folder) stays outside the repository.
const data = dataRoot(root);
moveLegacyStorage(root, path.join(data, 'app', 'session'));
app.setPath('userData', path.join(data, 'app'));
app.setPath('sessionData', path.join(data, 'app', 'session'));
app.setAppLogsPath(path.join(data, 'app', 'logs'));
app.disableHardwareAcceleration();
// The app is offline by design: refuse every host lookup, including requests made by Chromium itself.
app.commandLine.appendSwitch('host-resolver-rules', 'MAP * ~NOTFOUND');
let window: BrowserWindow;
let latest: Report | undefined;
let pending: Promise<Report> | undefined;
let readiness: ReadinessResult | null = null;
const page = pathToFileURL(path.join(__dirname, 'ui', 'index.html')).href;
function getReport(): Promise<Report> {
  pending ??= collectDiagnostics().then(sanitize).finally(() => { pending = undefined; });
  return pending;
}

app.whenReady().then(() => {
  session.defaultSession.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
  session.defaultSession.setPermissionCheckHandler(() => false);
  session.defaultSession.setDevicePermissionHandler(() => false);
  // Electron otherwise downloads spellcheck dictionaries outside the webRequest filter below.
  // Disabling the checker alone does not stop that download; the language list must be empty too.
  session.defaultSession.setSpellCheckerLanguages([]);
  session.defaultSession.setSpellCheckerEnabled(false);
  session.defaultSession.on('will-download', event => event.preventDefault());
  session.defaultSession.webRequest.onBeforeRequest((details, callback) => callback({ cancel: !details.url.startsWith(pathToFileURL(path.join(__dirname, 'ui')).href + '/') }));
  window = new BrowserWindow({ width: 1320, height: 880, minWidth: 800, minHeight: 600, backgroundColor: '#101216', title: 'SmallTeamDesk', webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false } });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', event => event.preventDefault());
  window.webContents.on('will-attach-webview', event => event.preventDefault());
  ipcMain.handle('diagnostics:collect', async event => {
    if (event.sender !== window.webContents || event.senderFrame !== window.webContents.mainFrame || event.senderFrame.url !== page) throw new Error('Untrusted sender');
    latest = await getReport();
    return latest;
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
  registerAccountHandlers({
    root: data, window: () => window, blocked: () => actionBlocked(readiness, 'start-claude'),
    trusted: event => event.sender === window.webContents && event.senderFrame === window.webContents.mainFrame && event.senderFrame.url === page
  });
  registerDesktopHandlers({
    root: data, project: root, window: () => window, blocked: () => actionBlocked(readiness, 'start-claude'),
    trusted: event => event.sender === window.webContents && event.senderFrame === window.webContents.mainFrame && event.senderFrame.url === page
  });
  registerInstanceHandlers({ root: data, project: root, report: getReport, trusted: event => event.sender === window.webContents && event.senderFrame === window.webContents.mainFrame && event.senderFrame.url === page });
  registerRulesHandlers({ root: data, trusted: event => event.sender === window.webContents && event.senderFrame === window.webContents.mainFrame && event.senderFrame.url === page });
  registerCompareHandlers({ root: data, window: () => window, trusted: event => event.sender === window.webContents && event.senderFrame === window.webContents.mainFrame && event.senderFrame.url === page });
  registerSettingsHandlers({ data, window: () => window, blocked: () => actionBlocked(readiness, 'inspect-settings'), trusted: event => event.sender === window.webContents && event.senderFrame === window.webContents.mainFrame && event.senderFrame.url === page });
  registerVscodeHandlers({ data, window: () => window, blocked: () => actionBlocked(readiness, 'start-claude'), trusted: event => event.sender === window.webContents && event.senderFrame === window.webContents.mainFrame && event.senderFrame.url === page });
  void window.loadURL(page);
});
app.on('window-all-closed', () => app.quit());
