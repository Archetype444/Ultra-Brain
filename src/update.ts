import { digest, randomHex } from './crypto.ts';
import { ID, REPOSITORY, exact, object } from './model.ts';
import { INSTALL_FILES, readZip } from './zip.ts';
import type { InstallFile } from './zip.ts';

export function compareVersions(a: string, b: string): number {
  const parse = (s: string): number[] => {
    if (!/^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/.test(s)) throw new Error('Only stable major.minor.patch releases are supported.');
    return s.split('.').map(Number);
  };
  const aa = parse(a), bb = parse(b);
  for (let i = 0; i < 3; i++) if (aa[i] !== bb[i]) return aa[i]! - bb[i]!;
  return 0;
}
export interface VerifiedPackage { version: string; checksum: string; files: Map<string, Uint8Array> }
const text = (b: Uint8Array): string => new TextDecoder('utf-8', { fatal: true }).decode(b);
const MAX_METADATA = 32768;
export async function verifyPackage(data: Uint8Array, expected: string, currentVersion: string, hostVersion: string): Promise<VerifiedPackage> {
  const checksum = expected.trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(checksum)) throw new Error('Paste the ZIP’s 64-character SHA-256 from the trusted GitHub release.');
  if (data.length > 4 * 1024 * 1024) throw new Error('The release ZIP exceeds 4 MiB.');
  if (await digest(data) !== checksum) throw new Error('The ZIP checksum does not match. Nothing was installed.');
  const files = readZip(data);
  if (files.get('update.json')!.length > MAX_METADATA || files.get('manifest.json')!.length > MAX_METADATA) throw new Error('Oversized package metadata.');
  const update: unknown = JSON.parse(text(files.get('update.json')!));
  const manifest: unknown = JSON.parse(text(files.get('manifest.json')!));
  if (!object(update) || !exact(update, ['format', 'id', 'repository', 'version', 'files']) || update.format !== 1
    || update.id !== ID || update.repository !== REPOSITORY || typeof update.version !== 'string'
    || !object(update.files) || !exact(update.files, INSTALL_FILES)) throw new Error('This package is not an Ultra-Brain release.');
  if (!object(manifest) || !exact(manifest, ['id', 'name', 'version', 'minAppVersion', 'description', 'author', 'authorUrl', 'isDesktopOnly'])
    || manifest.id !== ID || manifest.name !== 'Ultra-Brain' || manifest.version !== update.version
    || typeof manifest.minAppVersion !== 'string' || manifest.isDesktopOnly !== false
    || manifest.author !== 'Archetype444' || manifest.authorUrl !== 'https://github.com/Archetype444'
    || typeof manifest.description !== 'string' || manifest.description.length > 500) throw new Error('Unexpected plugin manifest.');
  if (compareVersions(update.version, currentVersion) <= 0) throw new Error('Choose a newer release. Same-version installs and downgrades are blocked.');
  if (compareVersions(hostVersion, manifest.minAppVersion) < 0) throw new Error('Update Obsidian before installing this release.');
  for (const name of INSTALL_FILES) {
    const expectedHash = update.files[name];
    if (typeof expectedHash !== 'string' || !/^[a-f0-9]{64}$/.test(expectedHash) || await digest(files.get(name)!) !== expectedHash) throw new Error(`Package integrity check failed: ${name}`);
    // Fatal UTF-8 decoding rejects accidental binary payloads. The checksum is
    // not a signature: a trusted release source is still required for code.
    if (!text(files.get(name)!)) throw new Error('An installation file is empty.');
  }
  return { version: update.version, checksum, files };
}

export interface Adapter {
  exists(path: string): Promise<boolean>; mkdir(path: string): Promise<void>;
  readBinary(path: string): Promise<ArrayBuffer>; writeBinary(path: string, data: ArrayBuffer): Promise<void>;
  read(path: string): Promise<string>; write(path: string, data: string): Promise<void>;
  remove(path: string): Promise<void>;
}
interface BackupEntry { existed: boolean; hash: string }
interface Journal { format: 1; state: 'applying' | 'complete'; backup: string; from: string; to: string; files: Record<InstallFile, BackupEntry> }
function pluginPath(configDir: string): string {
  if (!configDir || /[\\\x00-\x1f]/.test(configDir) || configDir.startsWith('/') || configDir.split('/').some(p => !p || p === '.' || p === '..')) throw new Error('Unsafe configuration path.');
  return `${configDir}/plugins/${ID}`;
}
const binary = (b: Uint8Array): ArrayBuffer => new Uint8Array(b).buffer;
function journalValue(raw: string): Journal {
  if (raw.length > MAX_METADATA) throw new Error('Invalid update journal.');
  const j: unknown = JSON.parse(raw);
  if (!object(j) || !exact(j, ['format', 'state', 'backup', 'from', 'to', 'files']) || j.format !== 1
    || !['applying', 'complete'].includes(j.state as string) || typeof j.backup !== 'string' || !/^\.ultra-brain-update-[a-f0-9]{32}$/.test(j.backup)
    || typeof j.from !== 'string' || typeof j.to !== 'string' || !object(j.files) || !exact(j.files, INSTALL_FILES)) throw new Error('Invalid update journal; restore plugin files manually.');
  compareVersions(j.from, j.to);
  for (const name of INSTALL_FILES) {
    const e = j.files[name];
    if (!object(e) || !exact(e, ['existed', 'hash']) || typeof e.existed !== 'boolean' || typeof e.hash !== 'string'
      || (e.existed ? !/^[a-f0-9]{64}$/.test(e.hash) : e.hash !== '')) throw new Error('Invalid backup metadata.');
  }
  return j as unknown as Journal;
}
export class Updater {
  private busy = false;
  private root: string;
  constructor(private adapter: Adapter, configDir: string) { this.root = pluginPath(configDir); }
  private get journal(): string { return this.root + '/update-journal.json'; }
  async recover(): Promise<boolean> {
    if (!await this.adapter.exists(this.journal)) return false;
    const j = journalValue(await this.adapter.read(this.journal));
    if (j.state === 'complete') return false;
    await this.restore(j); await this.adapter.remove(this.journal);
    return true;
  }
  private async restore(j: Journal): Promise<void> {
    // Validate every backup BEFORE restoring any file.
    const previous = new Map<string, Uint8Array>();
    for (const name of INSTALL_FILES) {
      if (!j.files[name].existed) continue;
      const b = new Uint8Array(await this.adapter.readBinary(`${this.root}/${j.backup}/${name}`));
      if (b.length > 2 * 1024 * 1024 || await digest(b) !== j.files[name].hash) throw new Error('The recovery copy is damaged; restore the plugin from a trusted ZIP.');
      previous.set(name, b);
    }
    const errors: unknown[] = [];
    for (const name of [...INSTALL_FILES.filter(f => f !== 'manifest.json'), 'manifest.json'] as InstallFile[]) {
      try {
        const target = `${this.root}/${name}`;
        const b = previous.get(name);
        if (b) await this.adapter.writeBinary(target, binary(b));
        else if (await this.adapter.exists(target)) await this.adapter.remove(target);
      } catch (e) { errors.push(e); }
    }
    if (errors.length) throw new Error('Update recovery was incomplete. Keep the backup folder and restore manually.');
  }
  async install(pkg: VerifiedPackage, currentVersion: string): Promise<void> {
    if (this.busy) throw new Error('An update is already running.');
    this.busy = true;
    try {
      if (await this.recover()) throw new Error('Recovered an interrupted update. Restart Obsidian before continuing.');
      if (compareVersions(pkg.version, currentVersion) <= 0) throw new Error('A newer release is required.');
      const oldManifest: unknown = JSON.parse(await this.adapter.read(`${this.root}/manifest.json`));
      if (!object(oldManifest) || oldManifest.id !== ID || oldManifest.version !== currentVersion) throw new Error('Installed files changed. Restart Obsidian before updating.');
      const backup = '.ultra-brain-update-' + randomHex(16);
      const backupPath = `${this.root}/${backup}`;
      if (await this.adapter.exists(backupPath)) throw new Error('Recovery folder already exists. Try again.');
      await this.adapter.mkdir(backupPath);
      const entries = {} as Record<InstallFile, BackupEntry>;
      for (const name of INSTALL_FILES) {
        const target = `${this.root}/${name}`;
        const existed = await this.adapter.exists(target);
        if (!existed && ['main.js', 'manifest.json', 'styles.css'].includes(name)) throw new Error('Current plugin files are missing. Reinstall manually.');
        const b = existed ? new Uint8Array(await this.adapter.readBinary(target)) : new Uint8Array();
        if (b.length > 2 * 1024 * 1024) throw new Error('Current plugin file is unexpectedly large.');
        entries[name] = { existed, hash: existed ? await digest(b) : '' };
        if (existed) {
          await this.adapter.writeBinary(`${backupPath}/${name}`, binary(b));
          if (await digest(new Uint8Array(await this.adapter.readBinary(`${backupPath}/${name}`))) !== entries[name].hash) throw new Error('Could not verify the recovery copy.');
        }
      }
      const j: Journal = { format: 1, state: 'applying', backup, from: currentVersion, to: pkg.version, files: entries };
      await this.adapter.write(this.journal, JSON.stringify(j));
      // The journal must survive a failed write before executable files change.
      const savedJournal = await this.adapter.read(this.journal);
      journalValue(savedJournal);
      if (savedJournal !== JSON.stringify(j)) throw new Error('Recovery journal could not be verified. Nothing was installed.');
      try {
        for (const name of [...INSTALL_FILES.filter(f => f !== 'manifest.json'), 'manifest.json'] as InstallFile[]) {
          await this.adapter.writeBinary(`${this.root}/${name}`, binary(pkg.files.get(name)!));
          if (await digest(new Uint8Array(await this.adapter.readBinary(`${this.root}/${name}`))) !== await digest(pkg.files.get(name)!)) throw new Error('Installation verification failed.');
        }
        j.state = 'complete'; await this.adapter.write(this.journal, JSON.stringify(j));
        if (await this.adapter.read(this.journal) !== JSON.stringify(j)) throw new Error('Completion journal could not be verified.');
      } catch (e) {
        await this.restore(j); await this.adapter.remove(this.journal);
        throw new Error('Update failed; previous plugin files were restored. ' + (e instanceof Error ? e.message : ''));
      }
    } finally { this.busy = false; }
  }
}

