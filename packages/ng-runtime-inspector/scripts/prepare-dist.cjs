'use strict';
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const dist = path.join(root, 'dist', 'ng-runtime-inspector');
const copy = (source, destination) => {
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  fs.cpSync(source, destination, { recursive: true });
};

for (const file of ['index.cjs', 'dashboard.html']) {
  copy(path.join(root, 'cli', file), path.join(dist, 'cli', file));
}
copy(path.join(root, 'schematics'), path.join(dist, 'schematics'));
for (const file of ['README.md', 'LICENSE']) {
  copy(path.join(root, file), path.join(dist, file));
}
const manifestPath = path.join(dist, 'package.json');
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
manifest.name = 'ng-runtime-inspector';
manifest.version = '0.3.0';
manifest.description = 'Local-first Angular runtime, browser, system process and network performance inspector for VS Code.';
manifest.license = 'MIT';
manifest.bin = { 'ng-inspector': './cli/index.cjs' };
manifest.schematics = './schematics/collection.json';
manifest.files = ['fesm2022/', 'types/', 'cli/', 'schematics/', 'README.md', 'LICENSE'];
manifest.dependencies = { ...(manifest.dependencies || {}), ws: '^8.18.0', systeminformation: '^6.0.2' };
manifest.engines = { node: '>=20.0.0' };
fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
console.log('Prepared npm package in dist/ng-runtime-inspector');
