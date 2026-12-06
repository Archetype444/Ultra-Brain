// A deliberately narrow ZIP reader: only small, uncompressed release archives
// produced by this project. No extraction library and no filesystem paths.
export const MAX_ZIP = 4 * 1024 * 1024;
export const INSTALL_FILES = ['main.js', 'manifest.json', 'styles.css', 'LICENSE', 'NOTICE.md', 'THIRD_PARTY_NOTICES.md'] as const;
export const PACKAGE_FILES = [...INSTALL_FILES, 'update.json'] as const;
export type InstallFile = typeof INSTALL_FILES[number];
export function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (const b of data) {
    crc ^= b;
    for (let n = 0; n < 8; n++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}
export function readZip(data: Uint8Array): Map<string, Uint8Array> {
  const fail = (): never => { throw new Error('Invalid release ZIP. Use the Ultra-Brain release asset, not GitHub’s source-code ZIP.'); };
  if (data.byteLength < 22 || data.byteLength > MAX_ZIP) fail();
  const v = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const eocd = data.length - 22;
  if (v.getUint32(eocd, true) !== 0x06054b50 || v.getUint16(eocd + 4, true) || v.getUint16(eocd + 6, true)
    || v.getUint16(eocd + 20, true) || v.getUint16(eocd + 8, true) !== PACKAGE_FILES.length
    || v.getUint16(eocd + 10, true) !== PACKAGE_FILES.length) fail();
  const size = v.getUint32(eocd + 12, true);
  const start = v.getUint32(eocd + 16, true);
  if (start + size !== eocd) fail();
  const files = new Map<string, Uint8Array>();
  let cursor = start;
  let localCursor = 0;
  const decoder = new TextDecoder('utf-8', { fatal: true });
  for (let i = 0; i < PACKAGE_FILES.length; i++) {
    if (cursor + 46 > eocd || v.getUint32(cursor, true) !== 0x02014b50) fail();
    const flags = v.getUint16(cursor + 8, true);
    const compression = v.getUint16(cursor + 10, true);
    const crc = v.getUint32(cursor + 16, true);
    const packed = v.getUint32(cursor + 20, true);
    const unpacked = v.getUint32(cursor + 24, true);
    const nameLength = v.getUint16(cursor + 28, true);
    const extra = v.getUint16(cursor + 30, true);
    const comment = v.getUint16(cursor + 32, true);
    const mode = (v.getUint32(cursor + 38, true) >>> 16) & 0xf000;
    const offset = v.getUint32(cursor + 42, true);
    if ((flags !== 0 && flags !== 0x800) || compression || packed !== unpacked || unpacked > 2 * 1024 * 1024
      || nameLength > 64 || !nameLength || extra || comment || v.getUint16(cursor + 34, true)
      || (mode !== 0 && mode !== 0x8000) || offset !== localCursor || cursor + 46 + nameLength > eocd) fail();
    const name = decoder.decode(data.subarray(cursor + 46, cursor + 46 + nameLength));
    if (!(PACKAGE_FILES as readonly string[]).includes(name) || files.has(name)) fail();
    if (offset + 30 > start || v.getUint32(offset, true) !== 0x04034b50 || v.getUint16(offset + 6, true) !== flags
      || v.getUint16(offset + 8, true) !== 0 || v.getUint32(offset + 14, true) !== crc
      || v.getUint32(offset + 18, true) !== packed || v.getUint32(offset + 22, true) !== unpacked
      || v.getUint16(offset + 26, true) !== nameLength || v.getUint16(offset + 28, true)) fail();
    const bodyStart = offset + 30 + nameLength;
    const bodyEnd = bodyStart + packed;
    if (bodyEnd > start || decoder.decode(data.subarray(offset + 30, bodyStart)) !== name) fail();
    const body = data.slice(bodyStart, bodyEnd);
    if (crc32(body) !== crc) fail();
    files.set(name, body); localCursor = bodyEnd; cursor += 46 + nameLength;
  }
  if (cursor !== eocd || localCursor !== start) fail();
  return files;
}
