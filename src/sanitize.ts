import os from 'node:os';
import type { Report } from './model';

// Exports are reconstructed from a fixed schema. Unknown fields never reach disk or renderer.
// Process and file names are untrusted: control characters could drive a terminal or forge report lines,
// and bidirectional or invisible characters could disguise an executable name.
const UNSAFE_CHARACTERS = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}]/gu;

export function sanitize(report: Report, home = os.homedir()): Report {
  const clean = (value: string): string => {
    let text = String(value).replace(UNSAFE_CHARACTERS, '\uFFFD').split(home).join('<HOME>');
    if (home.includes('\\')) text = text.replace(new RegExp(home.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), '<HOME>');
    return text.replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '<EMAIL>')
      .replace(/(?:sk-ant-|sk-)[A-Za-z0-9_-]+/g, '<REDACTED>')
      .replace(/(bearer\s+)[^\s]+/gi, '$1<REDACTED>');
  };
  const version = (v: string) => /^\d+(\.\d+){1,3}([+-][A-Za-z0-9.-]+)?$/.test(v) ? v : 'unknown';
  return {
    schemaVersion: 1, collectedAt: report.collectedAt, platform: clean(report.platform), osVersion: clean(report.osVersion), authentication: 'unknown',
    installations: report.installations.map(i => ({ product: i.product, path: clean(i.path), kind: clean(i.kind), version: version(i.version) })),
    processes: report.processes.map(p => ({ pid: p.pid, parentPid: p.parentPid, name: clean(p.name), started: clean(p.started) })),
    processObservation: report.processObservation === 'available' ? 'available' : 'unavailable',
    paths: report.paths.map(p => ({ label: clean(p.label), path: clean(p.path), state: p.state })),
    environment: report.environment.map(e => ({ name: e.name, present: e.present })),
    dotnet: report.dotnet.map(clean), risks: report.risks.map(r => ({ code: r.code, severity: r.severity, message: clean(r.message) })), limitations: report.limitations.map(clean)
  };
}
