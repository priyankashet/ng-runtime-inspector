'use strict';
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
fs.copyFileSync(path.join(root, 'cli', 'dashboard.html'), path.join(root, 'vscode-extension', 'dashboard.html'));
console.log('Synced shared dashboard to the VS Code extension.');
