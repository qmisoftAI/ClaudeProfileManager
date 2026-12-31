const fs = require('node:fs');
fs.cpSync('src/ui', 'dist/ui', { recursive: true });
fs.cpSync('tools/collect-windows.ps1', 'dist/collect-windows.ps1');
fs.cpSync('tools/start-claude.ps1', 'dist/start-claude.ps1');
fs.cpSync('tools/start-claude.sh', 'dist/start-claude.sh');
fs.cpSync('tools/desktop-control.ps1', 'dist/desktop-control.ps1');
fs.cpSync('tools/open-claude.ps1', 'dist/open-claude.ps1');
fs.cpSync('tools/end-process.ps1', 'dist/end-process.ps1');
fs.cpSync('tools/desktop-owners.ps1', 'dist/desktop-owners.ps1');
