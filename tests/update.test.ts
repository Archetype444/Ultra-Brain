import { test } from 'node:test';
import assert from 'node:assert/strict';
import { archive } from '../scripts/archive.mjs';
import { bytes, digest } from '../src/crypto.ts';
import { crc32, INSTALL_FILES, readZip } from '../src/zip.ts';
import { Updater, compareVersions, verifyPackage } from '../src/update.ts';
import type { Adapter } from '../src/update.ts';
const ROOT = '.obsidian/plugins/ultra-brain';
const manifest = (version: string) => ({ id: 'ultra-brain', name: 'Ultra-Brain', version, minAppVersion: '1.8.10', description: 'Offline flashcards', author: 'Archetype444', authorUrl: 'https://github.com/Archetype444', isDesktopOnly: false });
async function fixture(version = '0.2.0', patch: Record<string, unknown> = {}, badHash = false): Promise<Uint8Array> {
  const files: [string, Uint8Array][] = INSTALL_FILES.map(name => [name, bytes(name === 'manifest.json' ? JSON.stringify(manifest(version)) : name === 'main.js' ? 'module.exports = { version: "' + version + '" };' : name + ' contents')]);
  const hashes = Object.fromEntries(await Promise.all(files.map(async ([name, body]) => [name, await digest(body)])));
  if (badHash) hashes['main.js'] = 'a'.repeat(64);
  const update = { format: 1, id: 'ultra-brain', repository: 'Archetype444/Ultra-Brain', version, files: hashes, ...patch };
  files.push(['update.json', bytes(JSON.stringify(update))]); return archive(files);
}
const verify = async (data: Uint8Array, current = '0.1.0', host = '1.16.0') => verifyPackage(data, await digest(data), current, host);
test('valid project release ZIP is verified', async () => { const p = await verify(await fixture()); assert.equal(p.version, '0.2.0'); assert.equal(p.files.size, 7); });
test('checksum required and corruption rejected before installation', async () => {
  const zip = await fixture(); await assert.rejects(verifyPackage(zip, '', '0.1.0', '1.16.0'), /64-character/);
  await assert.rejects(verifyPackage(zip, '0'.repeat(64), '0.1.0', '1.16.0'), /checksum/);
});
test('same version, downgrade, and too old Obsidian are rejected', async () => {
  await assert.rejects(verify(await fixture('0.1.0')), /newer/); await assert.rejects(verify(await fixture('0.0.9')), /newer/);
  await assert.rejects(verify(await fixture(), '0.1.0', '1.0.0'), /Obsidian/);
});
test('wrong plugin, repository, metadata format and internal hashes are rejected', async () => {
  for (const patch of [{ id: 'other' }, { repository: 'attacker/repo' }, { format: 2 }, { extra: 'unrecognized' }]) await assert.rejects(verify(await fixture('0.2.0', patch)));
  await assert.rejects(verify(await fixture('0.2.0', {}, true)), /integrity/);
});
test('stable versions are parsed numerically without coercion', () => {
  assert(compareVersions('1.10.0', '1.9.0') > 0); assert.equal(compareVersions('0.1.0', '0.1.0'), 0);
  for (const s of ['v1.0.0', '1.0.0-beta', '../1', '01.0.0', '1.0', 'Infinity.0.0']) assert.throws(() => compareVersions(s, '0.1.0'));
});
test('CRC matches the standard published check vector', () => { assert.equal(crc32(bytes('123456789')), 0xcbf43926); });
test('truncated, oversized and arbitrary archives are rejected', async () => {
  const good = await fixture(); for (const bad of [good.slice(0, -1), new Uint8Array(4 * 1024 * 1024 + 1), bytes('not a zip')]) assert.throws(() => readZip(bad));
});
const central = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength).getUint32(b.length - 6, true);
for (const [name, mutate] of [
  ['encryption', (_b: Uint8Array, v: DataView, c: number) => { v.setUint16(6, 1, true); v.setUint16(c + 8, 1, true); }],
  ['compression', (_b: Uint8Array, v: DataView, c: number) => { v.setUint16(8, 8, true); v.setUint16(c + 10, 8, true); }],
  ['symlink', (_b: Uint8Array, v: DataView, c: number) => v.setUint32(c + 38, (0o120777 << 16) >>> 0, true)],
  ['oversized expanded length', (_b: Uint8Array, v: DataView, c: number) => v.setUint32(c + 24, 0xffffffff, true)],
  ['multi-disk archive', (b: Uint8Array, v: DataView) => v.setUint16(b.length - 18, 1, true)],
  ['unexpected count', (b: Uint8Array, v: DataView) => v.setUint16(b.length - 12, 99, true)],
  ['overlapping offsets', (_b: Uint8Array, v: DataView, c: number) => v.setUint32(c + 42, 1, true)],
  ['CRC corruption', (b: Uint8Array) => { b[40] = b[40]! ^ 1; }],
  ['local/central filename mismatch', (b: Uint8Array) => { b[30] = 88; }],
] as [string, (b: Uint8Array, v: DataView, c: number) => void][]) test('ZIP reader rejects ' + name, async () => {
  const zip = new Uint8Array(await fixture()); mutate(zip, new DataView(zip.buffer), central(zip)); assert.throws(() => readZip(zip));
});
for (const name of ['../main.js', '/main.js', 'A\\main.js', 'data.json', 'MAIN.JS']) test('ZIP rejects unsafe or unexpected entry ' + name, () => {
  const files: [string, Uint8Array][] = ['main.js', 'manifest.json', 'styles.css', 'LICENSE', 'NOTICE.md', 'THIRD_PARTY_NOTICES.md', 'update.json'].map(n => [n === 'main.js' ? name : n, bytes('x')]); assert.throws(() => readZip(archive(files)));
});
test('ZIP rejects duplicate entries', () => {
  const files: [string, Uint8Array][] = [...INSTALL_FILES, 'update.json'].map(n => [n === 'LICENSE' ? 'main.js' : n, bytes('x')]); assert.throws(() => readZip(archive(files)));
});
class Disk implements Adapter {
  files = new Map<string, Uint8Array>(); writes: string[] = []; failOnce = '';
  async exists(p: string) { return this.files.has(p); }
  async mkdir(p: string) { this.files.set(p, new Uint8Array()); }
  async readBinary(p: string): Promise<ArrayBuffer> { const b = this.files.get(p); if (!b) throw new Error('missing ' + p); return new Uint8Array(b).buffer; }
  async writeBinary(p: string, value: ArrayBuffer) { if (p === this.failOnce) { this.failOnce = ''; throw new Error('simulated disk error'); } this.writes.push(p); this.files.set(p, new Uint8Array(value).slice()); }
  async read(p: string) { return new TextDecoder().decode(await this.readBinary(p)); }
  async write(p: string, s: string) { await this.writeBinary(p, new Uint8Array(bytes(s)).buffer); }
  async remove(p: string) { this.writes.push(p); this.files.delete(p); }
}
async function disk(): Promise<Disk> {
  const d = new Disk();
  for (const name of ['main.js', 'manifest.json', 'styles.css']) await d.write(`${ROOT}/${name}`, name === 'manifest.json' ? JSON.stringify(manifest('0.1.0')) : 'old ' + name);
  await d.write('Notes/Private.md', 'must not change'); await d.write(`${ROOT}/data.json`, 'private scheduling state'); d.writes = []; return d;
}
test('installation only replaces allowlisted plugin files and keeps a verified backup', async () => {
  const d = await disk(), pkg = await verify(await fixture()); const updater = new Updater(d, '.obsidian'); await updater.install(pkg, '0.1.0');
  assert.equal(JSON.parse(await d.read(`${ROOT}/manifest.json`)).version, '0.2.0'); assert.equal(await d.read('Notes/Private.md'), 'must not change'); assert.equal(await d.read(`${ROOT}/data.json`), 'private scheduling state');
  assert(d.writes.every(p => p.startsWith(ROOT + '/') && !p.endsWith('/data.json')));
  const journal = JSON.parse(await d.read(`${ROOT}/update-journal.json`)); assert.equal(journal.state, 'complete'); assert.equal(await d.read(`${ROOT}/${journal.backup}/main.js`), 'old main.js');
  assert.equal(await updater.recover(), false);
});
test('a write failure restores all previous executable files and preserves user data', async () => {
  const d = await disk(); d.failOnce = `${ROOT}/styles.css`;
  await assert.rejects(new Updater(d, '.obsidian').install(await verify(await fixture()), '0.1.0'), /restored/);
  assert.equal(await d.read(`${ROOT}/main.js`), 'old main.js'); assert.equal(JSON.parse(await d.read(`${ROOT}/manifest.json`)).version, '0.1.0');
  assert.equal(await d.read(`${ROOT}/data.json`), 'private scheduling state'); assert(!await d.exists(`${ROOT}/update-journal.json`));
});
test('an interrupted update journal is recovered on next startup', async () => {
  const d = await disk(), backup = '.ultra-brain-update-' + 'a'.repeat(32), entries: Record<string, unknown> = {};
  for (const name of INSTALL_FILES) {
    const exists = await d.exists(`${ROOT}/${name}`); const b = exists ? new Uint8Array(await d.readBinary(`${ROOT}/${name}`)) : new Uint8Array();
    entries[name] = { existed: exists, hash: exists ? await digest(b) : '' };
    if (exists) await d.writeBinary(`${ROOT}/${backup}/${name}`, new Uint8Array(b).buffer);
  }
  await d.write(`${ROOT}/update-journal.json`, JSON.stringify({ format: 1, state: 'applying', backup, from: '0.1.0', to: '0.2.0', files: entries }));
  await d.write(`${ROOT}/main.js`, 'partial new code'); assert.equal(await new Updater(d, '.obsidian').recover(), true); assert.equal(await d.read(`${ROOT}/main.js`), 'old main.js');
});
test('malformed recovery paths are rejected without touching files', async () => {
  const d = await disk(); await d.write(`${ROOT}/update-journal.json`, JSON.stringify({ format: 1, state: 'applying', backup: '../../Notes', from: '0.1.0', to: '0.2.0', files: {} })); d.writes = [];
  await assert.rejects(new Updater(d, '.obsidian').recover()); assert.equal(d.writes.length, 0);
});
test('changed installation version and unsafe config path are rejected', async () => {
  const d = await disk(); await assert.rejects(new Updater(d, '.obsidian').install(await verify(await fixture()), '0.0.9'), /changed/);
  for (const p of ['../x', '/tmp', 'A\\B', 'A//B']) assert.throws(() => new Updater(d, p));
});
