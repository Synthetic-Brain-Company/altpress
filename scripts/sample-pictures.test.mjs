import { inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import {
  SAMPLE_PICTURE_SIZE,
  SAMPLE_PICTURES_BASE64,
} from "../packages/core/src/sample-pictures.ts";
import { drawPictures, HEIGHT, WIDTH } from "./make-sample-pictures.mjs";

// The four sample pictures (D-151) are drawn by a script and saved in the code. The saved copy must
// be the same as what the script draws, so nobody edits one without the other.
const saved = SAMPLE_PICTURES_BASE64.map((text) => Buffer.from(text, "base64"));

describe("the sample pictures", () => {
  it("are four PNG files of the size the code says", () => {
    expect(saved).toHaveLength(4);
    expect(SAMPLE_PICTURE_SIZE).toEqual({ width: WIDTH, height: HEIGHT });
    for (const file of saved) {
      expect(file.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
      expect(file.readUInt32BE(16)).toBe(WIDTH);
      expect(file.readUInt32BE(20)).toBe(HEIGHT);
      expect(file.length).toBeLessThan(40 * 1024);
    }
  });

  it("are the same bytes the script draws", () => {
    const drawn = drawPictures().map((file) => Buffer.from(file));
    expect(drawn).toHaveLength(4);
    for (const [index, file] of drawn.entries()) {
      expect(file.equals(saved[index] ?? Buffer.alloc(0)), `picture ${index + 1}`).toBe(true);
    }
  });

  it("are different from each other and not blank", () => {
    expect(new Set(saved.map((file) => file.toString("base64"))).size).toBe(4);
    for (const file of saved) {
      // Walk the chunks, join the image data, and look for more than one shade.
      const data = [];
      for (let at = 8; at < file.length; ) {
        const length = file.readUInt32BE(at);
        if (file.subarray(at + 4, at + 8).toString("latin1") === "IDAT") {
          data.push(file.subarray(at + 8, at + 8 + length));
        }
        at += 12 + length;
      }
      expect(new Set(inflateSync(Buffer.concat(data))).size).toBeGreaterThan(3);
    }
  });
});
