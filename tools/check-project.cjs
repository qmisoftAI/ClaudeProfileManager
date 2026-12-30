const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const excluded = new Set(['node_modules', '.runtime', 'dist', 'reports']);
const failures = [];
if (process.env.npm_config_global === 'true') failures.push('Global installation is prohibited for this project.');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
if (Object.hasOwn(manifest, 'workspaces')) failures.push('npm workspaces are prohibited.');
function walk(directory) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (directory === root && entry.name === '.git') continue;
    if (excluded.has(entry.name)) continue;
    const target = path.join(directory, entry.name);
    const relative = path.relative(root, target);
    if (entry.isSymbolicLink()) { failures.push(`Source link requires review: ${relative}`); continue; }
    if (entry.name === '.gitmodules' || entry.name === '.git') { failures.push(`Git submodule metadata prohibited: ${relative}`); continue; }
    if (directory !== root && ['package.json', 'package-lock.json', 'npm-shrinkwrap.json'].includes(entry.name)) failures.push(`Nested npm project prohibited: ${relative}`);
    if (entry.isDirectory()) walk(target);
  }
}
walk(root);
// Gitlinks can exist even when .gitmodules was deleted or the submodule is uninitialized.
const { spawnSync } = require('node:child_process');
const git = spawnSync('git', ['ls-files', '--stage', '-z'], { cwd: root, encoding: 'utf8', windowsHide: true });
if (git.status === 0 && git.stdout.split('\0').some(line => line.startsWith('160000 '))) failures.push('Tracked Git submodules are prohibited.');
if (failures.length) { console.error(failures.join('\n')); process.exitCode = 1; }
else console.log('Project layout: one npm project; no nested manifests or Git submodules detected.');
