/**
 * Reads a zip file from a `Blob` without loading all of it: it reads the list at the end of the
 * file, then one entry at a time. It works in a browser and in a Worker. A zip is untrusted input,
 * so every size is checked, and an entry is cut off as soon as it grows past its limit.
 */

export interface ZipEntry {
  name: string;
  /** Size in bytes as the zip says. Never trusted: `readZipEntry` counts the real bytes. */
  size: number;
  compressedSize: number;
  method: number;
  offset: number;
}

export class ZipReadError extends Error {}

/** More than any real export. A zip with more entries is refused. */
export const MAX_ZIP_ENTRIES = 50_000;
/** The biggest single entry that is read. A post is far smaller. */
export const MAX_ENTRY_BYTES = 8 * 1024 * 1024;

const END_SIGNATURE = 0x06054b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const LOCAL_SIGNATURE = 0x04034b50;

async function bytesOf(blob: Blob, start: number, end: number): Promise<DataView> {
  const buffer = await blob.slice(start, end).arrayBuffer();
  return new DataView(buffer);
}

/** Lists the entries. Folders are left out. */
export async function listZip(blob: Blob): Promise<ZipEntry[]> {
  if (blob.size < 22) throw new ZipReadError("This file is not a zip file.");
  const tailStart = Math.max(0, blob.size - (22 + 65_535));
  const tail = await bytesOf(blob, tailStart, blob.size);
  let end = -1;
  for (let at = tail.byteLength - 22; at >= 0; at -= 1) {
    if (tail.getUint32(at, true) === END_SIGNATURE) {
      end = at;
      break;
    }
  }
  if (end < 0) throw new ZipReadError("This file is not a zip file.");
  const count = tail.getUint16(end + 10, true);
  const size = tail.getUint32(end + 12, true);
  const offset = tail.getUint32(end + 16, true);
  if (count === 0xffff || size === 0xffffffff || offset === 0xffffffff) {
    throw new ZipReadError("This zip file is too big to read here.");
  }
  if (count > MAX_ZIP_ENTRIES) throw new ZipReadError("This zip file has too many files.");
  if (offset + size > blob.size) throw new ZipReadError("This zip file is damaged.");

  const central = await bytesOf(blob, offset, offset + size);
  const entries: ZipEntry[] = [];
  let at = 0;
  for (let index = 0; index < count; index += 1) {
    if (at + 46 > central.byteLength || central.getUint32(at, true) !== CENTRAL_SIGNATURE) {
      throw new ZipReadError("This zip file is damaged.");
    }
    const flags = central.getUint16(at + 8, true);
    const method = central.getUint16(at + 10, true);
    const compressedSize = central.getUint32(at + 20, true);
    const entrySize = central.getUint32(at + 24, true);
    const nameLength = central.getUint16(at + 28, true);
    const extraLength = central.getUint16(at + 30, true);
    const commentLength = central.getUint16(at + 32, true);
    const localOffset = central.getUint32(at + 42, true);
    if (at + 46 + nameLength > central.byteLength)
      throw new ZipReadError("This zip file is damaged.");
    const nameBytes = new Uint8Array(central.buffer, at + 46, nameLength);
    // Bit 11 says the name is UTF-8. Without it the name is old DOS text, which we read as UTF-8 too.
    const name = new TextDecoder("utf-8").decode(nameBytes);
    void flags;
    at += 46 + nameLength + extraLength + commentLength;
    if (name.endsWith("/")) continue;
    entries.push({ name, size: entrySize, compressedSize, method, offset: localOffset });
  }
  return entries;
}

async function inflate(bytes: Uint8Array, limit: number): Promise<Uint8Array> {
  const stream = new Blob([new Uint8Array(bytes)])
    .stream()
    .pipeThrough(new DecompressionStream("deflate-raw"));
  const reader = stream.getReader();
  const parts: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > limit) {
      await reader.cancel();
      throw new ZipReadError("A file inside the zip is too big.");
    }
    parts.push(value);
  }
  const out = new Uint8Array(total);
  let position = 0;
  for (const part of parts) {
    out.set(part, position);
    position += part.byteLength;
  }
  return out;
}

/** The bytes of one entry. Stored and deflated entries work. Anything else is refused. */
export async function readZipEntry(
  blob: Blob,
  entry: ZipEntry,
  limit: number = MAX_ENTRY_BYTES,
): Promise<Uint8Array> {
  if (entry.size > limit || entry.compressedSize > limit) {
    throw new ZipReadError("A file inside the zip is too big.");
  }
  const header = await bytesOf(blob, entry.offset, entry.offset + 30);
  if (header.byteLength < 30 || header.getUint32(0, true) !== LOCAL_SIGNATURE) {
    throw new ZipReadError("This zip file is damaged.");
  }
  const start = entry.offset + 30 + header.getUint16(26, true) + header.getUint16(28, true);
  const raw = new Uint8Array(await blob.slice(start, start + entry.compressedSize).arrayBuffer());
  if (raw.byteLength !== entry.compressedSize) throw new ZipReadError("This zip file is damaged.");
  if (entry.method === 0) return raw;
  if (entry.method === 8) return inflate(raw, limit);
  throw new ZipReadError("This zip file uses a way of packing that AltPress cannot read.");
}

export async function readZipText(blob: Blob, entry: ZipEntry, limit?: number): Promise<string> {
  return new TextDecoder("utf-8").decode(await readZipEntry(blob, entry, limit));
}
