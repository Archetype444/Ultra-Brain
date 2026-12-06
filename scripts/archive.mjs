// Deterministic, uncompressed ZIP writer. Runtime parsing is a separate module.
const table = Array.from({ length: 256 }, (_, i) => { let c = i; for (let n = 0; n < 8; n++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = b => { let c = 0xffffffff; for (const n of b) c = table[(c ^ n) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
export function archive(files) {
  const local = [], central = []; let offset = 0;
  for (const [name, raw] of files) {
    const filename = Buffer.from(name, 'utf8'), body = Buffer.from(raw), checksum = crc(body);
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x800, 6);
    h.writeUInt16LE(33, 12); h.writeUInt32LE(checksum, 14); h.writeUInt32LE(body.length, 18); h.writeUInt32LE(body.length, 22); h.writeUInt16LE(filename.length, 26);
    const d = Buffer.alloc(46); d.writeUInt32LE(0x02014b50, 0); d.writeUInt16LE(0x0314, 4); d.writeUInt16LE(20, 6); d.writeUInt16LE(0x800, 8);
    d.writeUInt16LE(33, 14); d.writeUInt32LE(checksum, 16); d.writeUInt32LE(body.length, 20); d.writeUInt32LE(body.length, 24); d.writeUInt16LE(filename.length, 28);
    d.writeUInt32LE((0o100644 << 16) >>> 0, 38); d.writeUInt32LE(offset, 42);
    local.push(h, filename, body); central.push(d, filename); offset += h.length + filename.length + body.length;
  }
  const cd = Buffer.concat(central), end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, cd, end]);
}
