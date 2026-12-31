import { execFile } from 'node:child_process';
import { lstat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { Report, PathHint, Installation } from './model';
import { relevantProcesses } from './process-tree';

export const ENV_NAMES = ['CLAUDE_CONFIG_DIR', 'ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CODE_OAUTH_TOKEN', 'ANTHROPIC_BASE_URL', 'CLAUDE_CODE_USE_BEDROCK', 'CLAUDE_CODE_USE_VERTEX', 'CLAUDE_CODE_USE_FOUNDRY'] as const;

// Helper processes never need Claude credentials, so they do not inherit them.
export function helperEnvironment(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const kept = Object.entries(env).filter(([name]) => !/^(ANTHROPIC_|CLAUDE|AWS_BEARER_TOKEN_BEDROCK$)/i.test(name));
  return { ...Object.fromEntries(kept), DOTNET_CLI_TELEMETRY_OPTOUT: '1', DOTNET_SKIP_FIRST_TIME_EXPERIENCE: '1' };
}

// Only fixed OS utilities are executable. Claude and discovered shims are never run.
export function runUtility(executable: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => execFile(executable, args, {
    windowsHide: true, timeout: 20000, maxBuffer: 2 * 1024 * 1024, encoding: 'utf8',
    env: { ...helperEnvironment(process.env), LC_ALL: 'C' }
  }, (error, stdout) => error ? reject(new Error('Read-only utility unavailable')) : resolve(stdout)));
}

// Linux and macOS. Start times have a resolution of one second.
export function readProcessList(text: string): Report['processes'] {
  return text.split('\n').map(line => /^\s*(\d+)\s+(\d+)\s+[A-Z][a-z]{2}\s+([A-Z][a-z]{2}\s+\d{1,2}\s+[\d:]{8}\s+\d{4})\s+(.+)$/.exec(line)).filter(m => m !== null).map(m => {
    const started = new Date(m[3]);
    return { pid: Number(m[1]), parentPid: Number(m[2]), name: path.basename(m[4].trim()), started: Number.isFinite(started.getTime()) ? started.toISOString() : 'unknown' };
  });
}
const PS_FIELDS = ['-o', 'pid=', '-o', 'ppid=', '-o', 'lstart=', '-o', 'comm='];
export async function processStart(pid: number): Promise<string | null> {
  try { const [row] = readProcessList(await runUtility('/bin/ps', [...PS_FIELDS, '-p', String(pid)])); return row && row.started !== 'unknown' ? row.started : null; } catch { return null; }
}

export async function inspectPath(target: string): Promise<PathHint['state']> {
  // Inspect every component before touching a descendant; never traverse a linked config root.
  const absolute = path.resolve(target);
  const parsed = path.parse(absolute);
  let cursor = parsed.root;
  for (const component of absolute.slice(parsed.root.length).split(path.sep).filter(Boolean)) {
    cursor = path.join(cursor, component);
    try { if ((await lstat(cursor)).isSymbolicLink()) return 'link-skipped'; }
    catch (error) { return (error as NodeJS.ErrnoException).code === 'ENOENT' ? 'missing' : 'unavailable'; }
  }
  return 'present';
}

// Appx family names are "<name>_<13-character publisher hash>". Anything else must not become a path component.
const PACKAGE_FAMILY = /^[A-Za-z0-9][A-Za-z0-9.-]*_[a-z0-9]{13}$/;

// Packaged (MSIX) Desktop redirects its roaming data below its package folder, so both layouts are reported separately.
export function windowsDesktopHints(roaming: string, local: string, packageFamilies: unknown): [string, string][] {
  const unpackaged = path.join(roaming, 'Claude');
  const hints: [string, string][] = [
    ['Desktop configuration (unpackaged install)', unpackaged],
    ['Desktop MCP metadata (unpackaged install; contents not read)', path.join(unpackaged, 'claude_desktop_config.json')]
  ];
  const families = Array.isArray(packageFamilies) ? packageFamilies.filter((f): f is string => typeof f === 'string' && PACKAGE_FAMILY.test(f)) : [];
  for (const family of new Set(families)) {
    const packaged = path.join(local, 'Packages', family, 'LocalCache', 'Roaming', 'Claude');
    hints.push([`Desktop configuration (packaged install ${family})`, packaged], [`Desktop MCP metadata (packaged install ${family}; contents not read)`, path.join(packaged, 'claude_desktop_config.json')]);
  }
  return hints;
}

export async function inspectHints(hints: [string, string][]): Promise<PathHint[]> {
  const paths: PathHint[] = [];
  for (const [label, target] of hints) paths.push({ label, path: target, state: await inspectPath(target) });
  return paths;
}

export function evaluateRisks(report: Pick<Report, 'environment' | 'installations' | 'paths'>): Report['risks'] {
  const risks: Report['risks'] = [
    { code: 'ISOLATION_UNVERIFIED', severity: 'warning', message: 'Complete authentication isolation has not been tested on this installation.' },
    { code: 'DESKTOP_UNSUPPORTED', severity: 'warning', message: 'Separate Claude Desktop windows are experimental and not supported by Anthropic.' },
    { code: 'INTEGRATIONS_UNKNOWN', severity: 'info', message: 'Parent processes are hints only; third-party authentication dependencies remain unknown.' }
  ];
  if (report.environment.some(e => e.present && e.name !== 'CLAUDE_CONFIG_DIR')) risks.push({ code: 'AUTH_ENV_PRESENT', severity: 'warning', message: 'Authentication or provider environment variables exist. Values were not collected.' });
  if (!report.installations.some(i => i.product === 'code')) risks.push({ code: 'CODE_NOT_DETECTED', severity: 'info', message: 'Claude Code was not detected in the inspected locations; this does not prove absence.' });
  if (report.paths.some(p => ['unavailable', 'link-skipped'].includes(p.state))) risks.push({ code: 'PARTIAL_PATHS', severity: 'warning', message: 'Some paths were inaccessible or linked and were skipped.' });
  return risks;
}

export async function collectDiagnostics(): Promise<Report> {
  const report: Report = {
    schemaVersion: 1, collectedAt: new Date().toISOString(), platform: process.platform,
    osVersion: `${os.type()} ${os.release()} ${os.arch()}`, authentication: 'unknown',
    installations: [], processes: [], processObservation: 'unavailable', paths: [], dotnet: [], risks: [],
    environment: ENV_NAMES.map(name => ({ name, present: Object.hasOwn(process.env, name) })),
    limitations: ['Authentication status is unknown; no credential contents are read.', 'Diagnostics execute no Claude command. Binary versions may be unknown.', 'Configuration presence does not establish active MCP servers.', 'Only the current user and known locations are inspected. No recursive project scan.', 'The app can start Claude Code under an added account with its own login folder. That separation of logins is unverified. The app performs no login or logout itself. It ends a running process only after the user selects and confirms it.']
  };
  const home = os.homedir();
  const config = process.env.CLAUDE_CONFIG_DIR;
  const hints: [string, string][] = [
    ['Code configuration', path.join(home, '.claude')],
    ['Code credential file (presence only)', path.join(home, '.claude', '.credentials.json')],
    ['Code settings (MCP/hooks possible; contents not read)', path.join(home, '.claude', 'settings.json')],
    ['Code global MCP metadata (contents not read)', path.join(home, '.claude.json')],
    ['Project MCP metadata (current directory only)', path.join(process.cwd(), '.mcp.json')]
  ];
  if (config && path.isAbsolute(config)) {
    hints.push(['Custom Code configuration', config], ['Custom Code credentials (presence only)', path.join(config, '.credentials.json')]);
  } else if (config) report.limitations.push('Relative custom configuration path was skipped.');
  if (process.platform === 'win32') {
    let packageFamilies: unknown;
    try {
      const modernShell = path.join(process.env.ProgramFiles || 'C:\\Program Files', 'PowerShell', '7', 'pwsh.exe');
      const shell = await inspectPath(modernShell) === 'present' ? modernShell : path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
      const raw = JSON.parse((await runUtility(shell, ['-NoLogo', '-NoProfile', '-NonInteractive', '-File', path.join(__dirname, 'collect-windows.ps1')])).replace(/^\uFEFF/, ''));
      report.installations = raw.installations || [];
      report.processes = raw.processes || [];
      report.processObservation = raw.processObservation === 'available' ? 'available' : 'unavailable';
      report.dotnet = raw.dotnet || [];
      packageFamilies = raw.desktopPackageFamilies;
      report.limitations.push(...(raw.limitations || []));
    } catch { report.limitations.push('Windows metadata collection failed or timed out (possibly script execution policy or OS permissions); report is partial. No policy was changed.'); }
    hints.push(...windowsDesktopHints(process.env.APPDATA || path.join(home, 'AppData', 'Roaming'), process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local'), packageFamilies));
  } else if (process.platform === 'linux' || process.platform === 'darwin') {
    hints.push(['Desktop configuration', process.platform === 'darwin' ? path.join(home, 'Library', 'Application Support', 'Claude') : path.join(home, '.config', 'Claude')]);
    const candidates = [path.join(home, '.local', 'bin', 'claude'), '/usr/local/bin/claude', '/opt/homebrew/bin/claude', '/usr/bin/claude'];
    for (const target of candidates) {
      const state = await inspectPath(target);
      if (state === 'present' || state === 'link-skipped') report.installations.push({ product: 'code', path: target, kind: state === 'link-skipped' ? 'linked candidate (not resolved)' : 'binary candidate', version: 'unknown' });
    }
    if (process.platform === 'darwin' && await inspectPath('/Applications/Claude.app') === 'present') report.installations.push({ product: 'desktop', path: '/Applications/Claude.app', kind: 'app bundle', version: 'unknown' });
    try {
      const rows = readProcessList(await runUtility('/bin/ps', ['-ax', ...PS_FIELDS]));
      if (!rows.length) throw new Error('No readable process list');
      report.processes = relevantProcesses(rows);
      report.processObservation = 'available';
    } catch { report.limitations.push('Process metadata unavailable.'); }
    report.limitations.push('Linux/macOS adapter is implemented but not validated on a normal desktop system. .NET and packaged desktop discovery remain partial.');
  } else report.limitations.push('Unsupported host platform.');
  report.paths = await inspectHints(hints);
  report.risks = evaluateRisks(report);
  return report;
}

export function readable(report: Report): string {
  return ['SmallTeamDesk — read-only diagnostics', `Collected: ${report.collectedAt}`, `Host: ${report.osVersion}`, 'Authentication: unknown', '', 'Installations', ...report.installations.map(i => `${i.product}: ${i.kind}; ${i.version}; ${i.path}`), '', 'Processes (observed only)', ...report.processes.map(p => `${p.pid} parent=${p.parentPid} ${p.name} started=${p.started}`), '', '.NET runtimes', ...report.dotnet, '', 'Paths (metadata only)', ...report.paths.map(p => `${p.state}: ${p.label}: ${p.path}`), '', 'Environment (presence only)', ...report.environment.map(e => `${e.name}: ${e.present}`), '', 'Risks', ...report.risks.map(r => `${r.severity}: ${r.code}: ${r.message}`), '', 'Limitations', ...report.limitations].join('\n');
}
