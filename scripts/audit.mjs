import { readFile, readdir, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
const read = path => readFile(path, 'utf8');
const meta = JSON.parse(await read('dist/metafile.json'));
const allowed = new Set(['obsidian', '@codemirror/state', '@codemirror/view']);
for (const input of Object.keys(meta.inputs)) assert(input.startsWith('src/'), `Unexpected bundled dependency: ${input}`);
for (const imp of Object.values(meta.outputs).flatMap(o => o.imports)) assert(imp.external && allowed.has(imp.path), `Unexpected runtime import: ${imp.path}`);
const forbidden = /\b(fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon|requestUrl|request|eval)\s*\(|\bnew\s+Function\b|innerHTML|outerHTML|insertAdjacentHTML|child_process|node:fs|localStorage|indexedDB/;
const sourceFiles = (await readdir('src')).filter(n => n.endsWith('.ts'));
for (const name of sourceFiles) assert(!forbidden.test(await read('src/' + name)), `Forbidden runtime capability in ${name}`);
assert(!forbidden.test(await read('main.js')), 'Forbidden runtime capability in bundle');
const css = await read('styles.css'); assert(!/@import|url\s*\(/i.test(css), 'Remote or embedded CSS resources are prohibited');
const manifest = JSON.parse(await read('manifest.json')); const pkg = JSON.parse(await read('package.json'));
assert.equal(manifest.id, 'ultra-brain'); assert.equal(manifest.name, 'Ultra-Brain'); assert.equal(pkg.version, manifest.version);
assert.equal(pkg.license, 'MIT'); assert(!pkg.dependencies || !Object.keys(pkg.dependencies).length, 'No bundled production dependencies are permitted');
const lock = JSON.parse(await read('package-lock.json'));
const licenses = new Set(['MIT', 'Apache-2.0', 'BSD-2-Clause', 'BSD-3-Clause', 'ISC', '0BSD', '(MIT OR Apache-2.0)']);
const dependencies = [];
for (const [path, p] of Object.entries(lock.packages)) {
  if (!path) continue;
  assert(licenses.has(p.license), `Review non-approved/missing dependency license: ${path}: ${p.license}`);
  assert(p.integrity && p.resolved?.startsWith('https://registry.npmjs.org/'), `Unpinned dependency source: ${path}`);
  dependencies.push({ name: path.replace(/^node_modules\//, ''), version: p.version, license: p.license, role: 'development-only', integrity: p.integrity });
}
await writeFile('dist/SBOM.json', JSON.stringify({ format: 1, plugin: 'ultra-brain', version: manifest.version, license: 'MIT', bundledThirdPartyPackages: [], hostModules: [...allowed], developmentDependencies: dependencies }, null, 2) + '\n');
console.log(`Capability and license checks passed: ${sourceFiles.length} source modules; zero bundled third-party packages.`);
