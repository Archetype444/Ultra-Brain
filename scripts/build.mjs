import { build } from 'esbuild';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
await mkdir('dist', { recursive: true });
const result = await build({ entryPoints: ['src/main.ts'], bundle: true, format: 'cjs', target: 'es2022', platform: 'browser',
  external: ['obsidian', '@codemirror/state', '@codemirror/view'], outfile: 'main.js', metafile: true,
  minify: false, sourcemap: false, legalComments: 'inline', charset: 'utf8' });
await writeFile('dist/metafile.json', JSON.stringify(result.metafile, null, 2));
let commit = process.env.GITHUB_SHA || 'uncommitted';
try { commit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch {}
const manifest = JSON.parse(await readFile('manifest.json', 'utf8'));
const inputs = {};
for (const file of Object.keys(result.metafile.inputs).sort()) inputs[file] = createHash('sha256').update(await readFile(file)).digest('hex');
await writeFile('dist/BUILD-INFO.json', JSON.stringify({ format: 1, version: manifest.version, sourceCommit: commit, inputs }, null, 2) + '\n');
console.log('Built main.js with only Obsidian and CodeMirror host imports.');
