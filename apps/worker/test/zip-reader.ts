import { crc32 } from "@altpress/exporter";

/**
 * Reads a zip the way unzip does, from the list at the end, and checks every size and check number.
 * Returns the files by name. Throws when anything does not add up.
 */
export function readZip(zip: Uint8Array): Map<string, Uint8Array> {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  const endAt = zip.length - 22;
  if (view.getUint32(endAt, true) !== 0x0605_4b50) throw new Error("No end of zip found.");
  const count = view.getUint16(endAt + 10, true);
  const listAt = view.getUint32(endAt + 16, true);
  const files = new Map<string, Uint8Array>();
  let at = listAt;
  for (let i = 0; i < count; i += 1) {
    if (view.getUint32(at, true) !== 0x0201_4b50) throw new Error("Bad list entry.");
    const crc = view.getUint32(at + 16, true);
    const size = view.getUint32(at + 20, true);
    const nameLength = view.getUint16(at + 28, true);
    const local = view.getUint32(at + 42, true);
    const name = new TextDecoder().decode(zip.subarray(at + 46, at + 46 + nameLength));
    const dataAt = local + 30 + view.getUint16(local + 26, true);
    const data = zip.subarray(dataAt, dataAt + size);
    if (crc32(data) !== crc) throw new Error(`Bad check number for ${name}.`);
    if (files.has(name)) throw new Error(`Name twice: ${name}.`);
    files.set(name, data);
    at += 46 + nameLength;
  }
  if (at !== endAt) throw new Error("The list does not end where the zip ends.");
  return files;
}

export const textOf = (data: Uint8Array | undefined): string => new TextDecoder().decode(data);
