import { collectDiagnostics, readable } from './diagnostics';
import { sanitize } from './sanitize';

async function main() {
  if (process.argv.slice(2).some(a => a !== '--json')) throw new Error('Usage: npm run diagnose -- [--json]');
  const report = sanitize(await collectDiagnostics());
  process.stdout.write(process.argv.includes('--json') ? JSON.stringify(report, null, 2) + '\n' : readable(report) + '\n');
}
main().catch(() => { console.error('Diagnostics could not complete. No configuration was changed.'); process.exitCode = 1; });
