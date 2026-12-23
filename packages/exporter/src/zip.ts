/**
 * A small zip writer with no outside code. It writes the "stored" kind (no squeezing), which is
 * right for pictures and good enough for text. It writes one file at a time, so a big site never
 * sits in memory whole (a Worker has 128 MB).
 *
 * A file whose size is known (text or bytes) gets its size and check number in its own header.
 * A file that arrives as a stream gets them right after its bytes (a "data descriptor"), and in
 * the list at the end, which is what zip programs read first.
 *
 * Plain zip, not zip64: at most 65,535 files and 4 GB. `checkZipLimits` lets a caller test that
 * first. A zip that goes over a limit while it is written stops with an error instead of ending
 * up broken in a way that looks fine.
 */

export const ZIP_MAX_FILES = 65_535;
/** Kept under 4 GB so that every offset fits in 32 bits. */
export const ZIP_MAX_BYTES = 0xffff_ffff - 64 * 1024 * 1024;

export class ZipError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ZipError";
  }
}

export type ZipData = string | Uint8Array | AsyncIterable<Uint8Array> | ReadableStream<Uint8Array>;

export interface ZipFile {
  /** A relative path with `/` between folders. No `..`, no leading `/`, no `\`. */
  name: string;
  data: ZipData;
  modified?: Date;
}

/** Tells whether a zip of this many files and bytes can be written. Returns a reason or null. */
export function checkZipLimits(files: number, bytes: number): string | null {
  if (files > ZIP_MAX_FILES) return "more than 65,535 files";
  if (bytes > ZIP_MAX_BYTES) return "more than 4 GB";
  return null;
}

const encoder = new TextEncoder();

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb8_8320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

/** Adds bytes to a running check number. Start with `0xffffffff`, finish with `crcDone`. */
export function crcUpdate(state: number, bytes: Uint8Array): number {
  let c = state;
  for (let i = 0; i < bytes.length; i += 1) {
    c = (CRC_TABLE[(c ^ (bytes[i] as number)) & 0xff] as number) ^ (c >>> 8);
  }
  return c >>> 0;
}
export const CRC_START = 0xffff_ffff;
export const crcDone = (state: number): number => (state ^ 0xffff_ffff) >>> 0;
export const crc32 = (bytes: Uint8Array): number => crcDone(crcUpdate(CRC_START, bytes));

function dosTime(date: Date): { time: number; date: number } {
  // Zip cannot hold a year before 1980. Local time does not exist for us: we write UTC.
  const year = Math.max(date.getUTCFullYear(), 1980);
  return {
    time: (date.getUTCHours() << 11) | (date.getUTCMinutes() << 5) | (date.getUTCSeconds() >> 1),
    date: ((year - 1980) << 9) | ((date.getUTCMonth() + 1) << 5) | date.getUTCDate(),
  };
}

const FLAG_DESCRIPTOR = 0x0008;
const FLAG_UTF8 = 0x0800;

function localHeader(
  name: Uint8Array,
  stamp: { time: number; date: number },
  crc: number,
  size: number,
  streamed: boolean,
): Uint8Array {
  const out = new Uint8Array(30 + name.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, 0x0403_4b50, true);
  view.setUint16(4, 20, true);
  view.setUint16(6, FLAG_UTF8 | (streamed ? FLAG_DESCRIPTOR : 0), true);
  view.setUint16(8, 0, true); // stored
  view.setUint16(10, stamp.time, true);
  view.setUint16(12, stamp.date, true);
  view.setUint32(14, streamed ? 0 : crc, true);
  view.setUint32(18, streamed ? 0 : size, true);
  view.setUint32(22, streamed ? 0 : size, true);
  view.setUint16(26, name.length, true);
  view.setUint16(28, 0, true);
  out.set(name, 30);
  return out;
}

function descriptor(crc: number, size: number): Uint8Array {
  const out = new Uint8Array(16);
  const view = new DataView(out.buffer);
  view.setUint32(0, 0x0807_4b50, true);
  view.setUint32(4, crc, true);
  view.setUint32(8, size, true);
  view.setUint32(12, size, true);
  return out;
}

interface Finished {
  name: Uint8Array;
  stamp: { time: number; date: number };
  crc: number;
  size: number;
  streamed: boolean;
  offset: number;
}

function centralEntry(file: Finished): Uint8Array {
  const out = new Uint8Array(46 + file.name.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, 0x0201_4b50, true);
  view.setUint16(4, (3 << 8) | 20, true); // made on Unix, so the permissions below count
  view.setUint16(6, 20, true);
  view.setUint16(8, FLAG_UTF8 | (file.streamed ? FLAG_DESCRIPTOR : 0), true);
  view.setUint16(10, 0, true);
  view.setUint16(12, file.stamp.time, true);
  view.setUint16(14, file.stamp.date, true);
  view.setUint32(16, file.crc, true);
  view.setUint32(20, file.size, true);
  view.setUint32(24, file.size, true);
  view.setUint16(28, file.name.length, true);
  view.setUint32(38, (0o100644 << 16) >>> 0, true);
  view.setUint32(42, file.offset, true);
  out.set(file.name, 46);
  return out;
}

function end(count: number, size: number, offset: number): Uint8Array {
  const out = new Uint8Array(22);
  const view = new DataView(out.buffer);
  view.setUint32(0, 0x0605_4b50, true);
  view.setUint16(8, count, true);
  view.setUint16(10, count, true);
  view.setUint32(12, size, true);
  view.setUint32(16, offset, true);
  return out;
}

/** A name that is safe to extract: relative, forward slashes, no `..`, no control characters. */
export function checkZipName(name: string): void {
  const bad =
    name.length === 0 ||
    name.length > 250 ||
    name.startsWith("/") ||
    name.endsWith("/") ||
    name.includes("\\") ||
    // biome-ignore lint/suspicious/noControlCharactersInRegex: this is the check for them.
    /[\u0000-\u001f\u007f]/.test(name) ||
    name.split("/").some((part) => part === "" || part === "." || part === "..");
  if (bad) throw new ZipError("A file name in the zip is not safe.");
}

async function* chunksOf(data: AsyncIterable<Uint8Array> | ReadableStream<Uint8Array>) {
  if (data instanceof ReadableStream) {
    const reader = data.getReader();
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) return;
        yield value;
      }
    } finally {
      reader.releaseLock();
    }
  } else {
    yield* data;
  }
}

export interface ZipLimits {
  maxFiles?: number;
  maxBytes?: number;
}

async function* write(
  files: AsyncIterable<ZipFile> | Iterable<ZipFile>,
  limits: ZipLimits,
): AsyncGenerator<Uint8Array> {
  const maxFiles = limits.maxFiles ?? ZIP_MAX_FILES;
  const maxBytes = limits.maxBytes ?? ZIP_MAX_BYTES;
  let offset = 0;
  const done: Finished[] = [];
  const names = new Set<string>();
  for await (const file of files) {
    checkZipName(file.name);
    if (names.has(file.name)) throw new ZipError("Two files in the zip have the same name.");
    names.add(file.name);
    if (done.length >= maxFiles) throw new ZipError("The zip has too many files.");
    const name = encoder.encode(file.name);
    const stamp = dosTime(file.modified ?? new Date());
    const start = offset;
    const { data } = file;
    if (typeof data === "string" || data instanceof Uint8Array) {
      const bytes = typeof data === "string" ? encoder.encode(data) : data;
      const crc = crc32(bytes);
      const header = localHeader(name, stamp, crc, bytes.length, false);
      offset += header.length + bytes.length;
      if (offset > maxBytes) throw new ZipError("The zip is too big.");
      yield header;
      yield bytes;
      done.push({ name, stamp, crc, size: bytes.length, streamed: false, offset: start });
    } else {
      const header = localHeader(name, stamp, 0, 0, true);
      offset += header.length;
      yield header;
      let state = CRC_START;
      let size = 0;
      for await (const chunk of chunksOf(data)) {
        state = crcUpdate(state, chunk);
        size += chunk.length;
        offset += chunk.length;
        if (offset > maxBytes) throw new ZipError("The zip is too big.");
        yield chunk;
      }
      const crc = crcDone(state);
      const tail = descriptor(crc, size);
      offset += tail.length;
      yield tail;
      done.push({ name, stamp, crc, size, streamed: true, offset: start });
    }
  }
  let size = 0;
  for (const file of done) {
    const entry = centralEntry(file);
    size += entry.length;
    yield entry;
  }
  yield end(done.length, size, offset);
}

/**
 * The zip as a stream of bytes. Files are read one at a time, only as fast as the reader takes
 * the bytes. An error in `files` ends the stream with that error, so the download fails loudly
 * instead of finishing as a zip that looks whole.
 */
export function zipStream(
  files: AsyncIterable<ZipFile> | Iterable<ZipFile>,
  limits: ZipLimits = {},
): ReadableStream<Uint8Array> {
  const parts = write(files, limits);
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      const next = await parts.next();
      if (next.done) controller.close();
      else controller.enqueue(next.value);
    },
    async cancel() {
      await parts.return(undefined);
    },
  });
}
