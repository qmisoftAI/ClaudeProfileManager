import type { Report } from './model';

export type CheckedAction = 'prepare-draft' | 'inspect-settings' | 'start-claude';
export interface ReadinessCheck { id: string; label: string; status: 'pass' | 'warning' | 'error'; detail: string; blocks: CheckedAction[] }
export interface ReadinessResult { checkedAt: string; checks: ReadinessCheck[]; overrideActive: boolean }
export interface RuntimeInfo { platform: string; arch: string; node: string; electron: string }
const actions: CheckedAction[] = ['prepare-draft', 'inspect-settings', 'start-claude'];
function versionAtLeast(value: string, required: number[]): boolean {
  if (!/^\d+\.\d+\.\d+$/.test(value)) return false;
  const actual = value.split('.').map(Number);
  for (let i = 0; i < required.length; i++) { if (actual[i] > required[i]) return true; if (actual[i] < required[i]) return false; }
  return true;
}
export function checkReadiness(report: Report | null, runtime: RuntimeInfo): ReadinessResult {
  const checks: ReadinessCheck[] = [];
  const supported = ['win32', 'linux', 'darwin'].includes(runtime.platform) && ['x64', 'arm64'].includes(runtime.arch);
  checks.push({ id: 'platform', label: 'Operating system and architecture', status: supported ? 'pass' : 'error', detail: supported ? `${runtime.platform} / ${runtime.arch}. Native integration still requires platform-specific validation.` : 'This platform or architecture has not been validated.', blocks: supported ? [] : actions });
  const nodeOk = versionAtLeast(runtime.node, [22, 0, 0]);
  checks.push({ id: 'runtime', label: 'Bundled Node.js runtime', status: nodeOk ? 'pass' : 'error', detail: nodeOk ? `Node ${runtime.node}. This checks the bundled runtime, not a global npm installation.` : 'Bundled Node.js 22 or later could not be established.', blocks: nodeOk ? [] : actions });
  const electronOk = versionAtLeast(runtime.electron, [45, 8, 3]);
  checks.push({ id: 'electron-baseline', label: 'Electron dependency baseline', status: electronOk ? 'pass' : 'error', detail: electronOk ? `Electron ${runtime.electron} meets the locally recorded 45.8.3 baseline. This is not a fresh vulnerability audit.` : `Electron ${runtime.electron} does not meet the 45.8.3 baseline from the reported audit. Update and validate the dependency.`, blocks: electronOk ? [] : actions });
  if (!report) checks.push({ id: 'collection', label: 'Installation discovery', status: 'error', detail: 'Discovery failed. The app remains usable for diagnostics; installation state is unknown.', blocks: actions });
  else {
    const code = report.installations.some(i => i.product === 'code');
    checks.push({ id: 'claude-code', label: 'Claude Code installation', status: code ? 'pass' : 'warning', detail: code ? 'At least one executable or shim candidate was detected. Installer origin and launch compatibility are not verified.' : 'No candidate was found in the inspected locations. This is not proof of absence. Adding an account does not require launching Claude.', blocks: [] });
    checks.push({ id: 'processes', label: 'Process observation', status: report.processObservation === 'available' ? 'pass' : 'warning', detail: report.processObservation === 'available' ? 'Process metadata was available during this snapshot.' : 'Process visibility is unavailable, possibly because of permissions or script policy. No policy was changed.', blocks: [] });
  }
  checks.push({ id: 'launch', label: 'Separate logins', status: 'warning', detail: 'Claude Code can start under an added account with its own login folder. The separation has not been tested on this computer yet. Each account opens in its own Claude Desktop window, which Anthropic does not support.', blocks: [] });
  return { checkedAt: new Date().toISOString(), checks, overrideActive: false };
}
export function actionBlocked(result: ReadinessResult | null, action: CheckedAction): boolean {
  return !result || (!result.overrideActive && result.checks.some(check => check.status === 'error' && check.blocks.includes(action)));
}
