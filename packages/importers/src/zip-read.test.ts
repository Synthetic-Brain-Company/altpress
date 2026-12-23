import { describe, expect, it } from "vitest";
import { buildZip } from "./test-zip";
import {
  listZip,
  MAX_ZIP_ENTRIES,
  readZipEntry,
  readZipText,
  type ZipEntry,
  ZipReadError,
} from "./zip-read";

describe("reading a zip", () => {
  it("lists and reads packed and stored files", async () => {
    for (const store of [false, true]) {
      const zip = await buildZip({ "a.txt": "hello", "posts/b é.html": "<p>wörld</p>" }, { store });
      const entries = await listZip(zip);
      expect(entries.map((entry) => entry.name)).toEqual(["a.txt", "posts/b é.html"]);
      expect(await readZipText(zip, entries[0] as ZipEntry)).toBe("hello");
      expect(await readZipText(zip, entries[1] as ZipEntry)).toBe("<p>wörld</p>");
    }
  });

  it("leaves folders out", async () => {
    const zip = await buildZip({ "posts/": "", "posts/a.html": "x" });
    expect((await listZip(zip)).map((entry) => entry.name)).toEqual(["posts/a.html"]);
  });

  it("refuses a file that is not a zip, or is cut short", async () => {
    await expect(listZip(new Blob(["this is not a zip file at all, no"]))).rejects.toBeInstanceOf(
      ZipReadError,
    );
    await expect(listZip(new Blob(["tiny"]))).rejects.toThrow("not a zip");
    const zip = await buildZip({ "a.txt": "hello" });
    await expect(listZip(zip.slice(0, zip.size - 5))).rejects.toBeInstanceOf(ZipReadError);
  });

  it("stops a file that is bigger than the limit, by its size and by its real bytes", async () => {
    const zip = await buildZip({ "big.txt": "a".repeat(5000) });
    const entry = (await listZip(zip))[0] as ZipEntry;
    await expect(readZipEntry(zip, entry, 1000)).rejects.toThrow("too big");
    // A zip can lie about the size. The real bytes are counted while they are unpacked.
    await expect(readZipEntry(zip, { ...entry, size: 10 }, 1000)).rejects.toThrow("too big");
    expect((await readZipEntry(zip, entry, 5000)).length).toBe(5000);
  });

  it("refuses a way of packing it cannot read", async () => {
    const zip = await buildZip({ "a.txt": "hello" });
    const entry = (await listZip(zip))[0] as ZipEntry;
    await expect(readZipEntry(zip, { ...entry, method: 12 })).rejects.toThrow("cannot read");
  });

  it("refuses a list that says there are too many files, or that points outside the file", async () => {
    const zip = await buildZip({ "a.txt": "hello" });
    const bytes = new Uint8Array(await zip.arrayBuffer());
    const view = new DataView(bytes.buffer);
    const end = bytes.length - 22;
    const many = new Uint8Array(bytes);
    new DataView(many.buffer).setUint16(end + 10, MAX_ZIP_ENTRIES + 1, true);
    await expect(listZip(new Blob([many]))).rejects.toThrow("too many files");
    const far = new Uint8Array(bytes);
    new DataView(far.buffer).setUint32(end + 16, view.getUint32(end + 16, true) + 1000, true);
    await expect(listZip(new Blob([far]))).rejects.toThrow("damaged");
    const big = new Uint8Array(bytes);
    new DataView(big.buffer).setUint16(end + 10, 0xffff, true);
    await expect(listZip(new Blob([big]))).rejects.toThrow("too big to read");
  });

  it("refuses a file whose packed size is over the limit even if its size is small", async () => {
    const zip = await buildZip({ "a.txt": "hello" });
    const entry = (await listZip(zip))[0] as ZipEntry;
    await expect(
      readZipEntry(zip, { ...entry, size: 1, compressedSize: 5000 }, 1000),
    ).rejects.toThrow("too big");
  });

  it("refuses an entry whose place in the file is wrong", async () => {
    const zip = await buildZip({ "a.txt": "hello" });
    const entry = (await listZip(zip))[0] as ZipEntry;
    await expect(readZipEntry(zip, { ...entry, offset: 3 })).rejects.toThrow("damaged");
  });
});
