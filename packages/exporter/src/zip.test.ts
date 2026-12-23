import { describe, expect, it } from "vitest";
import {
  checkZipLimits,
  checkZipName,
  crc32,
  ZIP_MAX_BYTES,
  ZIP_MAX_FILES,
  ZipError,
  zipStream,
} from "./zip";

async function bytesOf(stream: ReadableStream<Uint8Array>): Promise<Uint8Array> {
  const parts: Uint8Array[] = [];
  const reader = stream.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
  }
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

interface Entry {
  name: string;
  data: Uint8Array;
  crc: number;
  flags: number;
  mode: number;
}

/** Reads the zip the way unzip does: from the list at the end. Checks every size and check number. */
function readZip(zip: Uint8Array): Entry[] {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  const endAt = zip.length - 22;
  expect(view.getUint32(endAt, true)).toBe(0x0605_4b50);
  const count = view.getUint16(endAt + 10, true);
  const listSize = view.getUint32(endAt + 12, true);
  const listAt = view.getUint32(endAt + 16, true);
  expect(listAt + listSize).toBe(endAt);
  const entries: Entry[] = [];
  let at = listAt;
  for (let i = 0; i < count; i += 1) {
    expect(view.getUint32(at, true)).toBe(0x0201_4b50);
    const flags = view.getUint16(at + 8, true);
    const crc = view.getUint32(at + 16, true);
    const size = view.getUint32(at + 20, true);
    expect(view.getUint32(at + 24, true)).toBe(size);
    const nameLength = view.getUint16(at + 28, true);
    const mode = view.getUint32(at + 38, true) >>> 16;
    const local = view.getUint32(at + 42, true);
    const name = new TextDecoder().decode(zip.subarray(at + 46, at + 46 + nameLength));
    expect(view.getUint32(local, true)).toBe(0x0403_4b50);
    // The two headers say the same about the name encoding and the descriptor.
    expect(view.getUint16(local + 6, true)).toBe(flags);
    // Made on Unix (3), so the permissions in the list are read.
    expect(view.getUint16(at + 4, true) >> 8).toBe(3);
    const localName = view.getUint16(local + 26, true);
    const dataAt = local + 30 + localName;
    const data = zip.subarray(dataAt, dataAt + size);
    expect(crc32(data)).toBe(crc);
    if (flags & 0x0008) {
      // Streamed: the local header holds zeros and the numbers follow the bytes.
      expect(view.getUint32(local + 14, true)).toBe(0);
      expect(view.getUint32(dataAt + size, true)).toBe(0x0807_4b50);
      expect(view.getUint32(dataAt + size + 4, true)).toBe(crc);
      expect(view.getUint32(dataAt + size + 8, true)).toBe(size);
    } else {
      expect(view.getUint32(local + 14, true)).toBe(crc);
      expect(view.getUint32(local + 18, true)).toBe(size);
    }
    entries.push({ name, data, crc, flags, mode });
    at += 46 + nameLength;
  }
  expect(at).toBe(endAt);
  return entries;
}

const text = (entry: Entry | undefined) => new TextDecoder().decode(entry?.data);

describe("crc32", () => {
  it("matches the known check value", () => {
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf4_3926);
    expect(crc32(new Uint8Array())).toBe(0);
  });
});

describe("zipStream", () => {
  it("writes text, bytes and streams that read back whole", async () => {
    async function* chunks() {
      yield new Uint8Array([1, 2, 3]);
      yield new Uint8Array([4, 5]);
    }
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array([9, 8]));
        controller.enqueue(new Uint8Array([7]));
        controller.close();
      },
    });
    const zip = await bytesOf(
      zipStream([
        { name: "a.txt", data: "héllo" },
        { name: "dir/b.bin", data: new Uint8Array([0, 255, 128]) },
        { name: "c.bin", data: chunks() },
        { name: "d.bin", data: stream },
        { name: "empty.txt", data: "" },
        { name: "ünï/名前.txt", data: "x" },
      ]),
    );
    const entries = readZip(zip);
    expect(entries.map((entry) => entry.name)).toEqual([
      "a.txt",
      "dir/b.bin",
      "c.bin",
      "d.bin",
      "empty.txt",
      "ünï/名前.txt",
    ]);
    expect(text(entries[0])).toBe("héllo");
    expect([...(entries[1]?.data ?? [])]).toEqual([0, 255, 128]);
    expect([...(entries[2]?.data ?? [])]).toEqual([1, 2, 3, 4, 5]);
    expect([...(entries[3]?.data ?? [])]).toEqual([9, 8, 7]);
    expect(entries[4]?.data.length).toBe(0);
    // Streams have a descriptor, known sizes do not. Every name is marked as UTF-8.
    expect(entries.map((entry) => Boolean(entry.flags & 0x0008))).toEqual([
      false,
      false,
      true,
      true,
      false,
      false,
    ]);
    expect(entries.every((entry) => (entry.flags & 0x0800) !== 0)).toBe(true);
    expect(entries.every((entry) => entry.mode === 0o100644)).toBe(true);
  });

  it("writes an empty zip when there are no files", async () => {
    const zip = await bytesOf(zipStream([]));
    expect(zip.length).toBe(22);
    expect(readZip(zip)).toEqual([]);
  });

  it("takes files from an async source one at a time", async () => {
    let made = 0;
    async function* files() {
      for (const name of ["one", "two", "three"]) {
        made += 1;
        yield { name: `${name}.txt`, data: name };
      }
    }
    const reader = zipStream(files()).getReader();
    await reader.read();
    // The first file is asked for, not the rest.
    expect(made).toBe(1);
    await reader.cancel();
    expect(made).toBe(1);
  });

  it("stops with an error when a file source fails, so the zip does not look whole", async () => {
    async function* broken() {
      yield { name: "ok.txt", data: "fine" };
      throw new Error("the disk is gone");
    }
    await expect(bytesOf(zipStream(broken()))).rejects.toThrow("the disk is gone");
    async function* brokenData() {
      yield new Uint8Array([1]);
      throw new Error("the stream broke");
    }
    await expect(bytesOf(zipStream([{ name: "a.bin", data: brokenData() }]))).rejects.toThrow(
      "the stream broke",
    );
  });

  it("refuses two files with one name", async () => {
    await expect(
      bytesOf(
        zipStream([
          { name: "a.txt", data: "1" },
          { name: "a.txt", data: "2" },
        ]),
      ),
    ).rejects.toThrow(ZipError);
  });

  it("refuses an unsafe name", async () => {
    for (const name of [
      "../x",
      "/x",
      "a/../x",
      "a\\b",
      "a//b",
      "dir/",
      "",
      "./x",
      "a\nb",
      "a/./b",
    ]) {
      expect(() => checkZipName(name), name).toThrow(ZipError);
      await expect(bytesOf(zipStream([{ name, data: "x" }]))).rejects.toThrow(ZipError);
    }
    expect(() => checkZipName("posts/my-post.md")).not.toThrow();
  });

  it("writes the time of a file", async () => {
    const zip = await bytesOf(
      zipStream([{ name: "a.txt", data: "x", modified: new Date("2026-12-23T13:45:30Z") }]),
    );
    const view = new DataView(zip.buffer);
    expect(view.getUint16(10, true)).toBe((13 << 11) | (45 << 5) | 15);
    expect(view.getUint16(12, true)).toBe(((2026 - 1980) << 9) | (12 << 5) | 23);
  });
});

describe("zipStream limits", () => {
  const file = (name: string) => ({ name, data: "x" });

  it("stops at the file limit and not before", async () => {
    const two = await bytesOf(zipStream([file("a"), file("b")], { maxFiles: 2 }));
    expect(readZip(two)).toHaveLength(2);
    await expect(
      bytesOf(zipStream([file("a"), file("b"), file("c")], { maxFiles: 2 })),
    ).rejects.toThrow("too many files");
  });

  it("stops at the size limit for known sizes and for streams", async () => {
    await expect(
      bytesOf(zipStream([{ name: "a", data: new Uint8Array(100) }], { maxBytes: 50 })),
    ).rejects.toThrow("too big");
    async function* chunks() {
      yield new Uint8Array(40);
      yield new Uint8Array(40);
    }
    await expect(
      bytesOf(zipStream([{ name: "a", data: chunks() }], { maxBytes: 100 })),
    ).rejects.toThrow("too big");
    // Within the limit it works. The headers count too.
    const ok = await bytesOf(
      zipStream([{ name: "a", data: new Uint8Array(10) }], { maxBytes: 100 }),
    );
    expect(readZip(ok)).toHaveLength(1);
  });

  it("closes the file source when the reader cancels", async () => {
    let closed = false;
    async function* source() {
      try {
        yield { name: "one.txt", data: "1" };
        yield { name: "two.txt", data: "2" };
      } finally {
        closed = true;
      }
    }
    const reader = zipStream(source()).getReader();
    await reader.read();
    await reader.cancel();
    expect(closed).toBe(true);
  });

  it("clamps a time before 1980 to 1980", async () => {
    const zip = await bytesOf(
      zipStream([{ name: "a.txt", data: "x", modified: new Date("1970-01-01T00:00:00Z") }]),
    );
    const view = new DataView(zip.buffer);
    expect(view.getUint16(12, true)).toBe((0 << 9) | (1 << 5) | 1);
  });
});

describe("checkZipLimits", () => {
  it("names the limit that is passed", () => {
    expect(checkZipLimits(10, 10)).toBeNull();
    expect(checkZipLimits(ZIP_MAX_FILES, ZIP_MAX_BYTES)).toBeNull();
    expect(checkZipLimits(ZIP_MAX_FILES + 1, 0)).toContain("65,535 files");
    expect(checkZipLimits(0, ZIP_MAX_BYTES + 1)).toContain("4 GB");
  });
});
