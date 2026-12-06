import { build } from 'esbuild';
import { readdir } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
const tests = (await readdir('tests')).filter(f => f.endsWith('.test.ts')).map(f => 'tests/' + f);
await build({ entryPoints: tests, outdir: 'dist/tests', bundle: true, platform: 'node', format: 'esm', target: 'node24',
  plugins: [{ name: 'test-host', setup(b) { b.onResolve({ filter: /^obsidian$/ }, () => ({ path: path.resolve('tests/host.ts') })); } }] });
const result = spawnSync(process.execPath, ['--test', ...tests.map(t => 'dist/' + t.replace(/\.ts$/, '.js'))], { stdio: 'inherit' });
process.exitCode = result.status ?? 1;
