const fs = require('node:fs');
fs.cpSync('src/ui', 'dist/ui', { recursive: true });
fs.cpSync('tools/collect-windows.ps1', 'dist/collect-windows.ps1');
