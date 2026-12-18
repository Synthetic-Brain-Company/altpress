import { describe, expect, it } from "vitest";
import { MAX_SIDE, readImageInfo } from "./image-info";

const bytes = (...parts: (number[] | string)[]) =>
  new Uint8Array(
    parts.flatMap((part) =>
      typeof part === "string" ? [...part].map((c) => c.charCodeAt(0)) : part,
    ),
  );
const be32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const be16 = (n: number) => [(n >> 8) & 255, n & 255];
const le16 = (n: number) => [n & 255, (n >> 8) & 255];
const le24 = (n: number) => [n & 255, (n >> 8) & 255, (n >> 16) & 255];

const png = (w: number, h: number) =>
  bytes(
    [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
    be32(13),
    "IHDR",
    be32(w),
    be32(h),
    [8, 6, 0, 0, 0],
  );
const gif = (w: number, h: number, v = "GIF89a") => bytes(v, le16(w), le16(h), [0, 0, 0]);
// A JPEG with a comment segment first, then the frame header.
const jpeg = (w: number, h: number, sof = 0xc0) =>
  bytes(
    [0xff, 0xd8],
    [0xff, 0xfe],
    be16(6),
    "abcd",
    [0xff, sof],
    be16(17),
    [8],
    be16(h),
    be16(w),
    [3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1],
  );
const webpLossy = (w: number, h: number) =>
  bytes(
    "RIFF",
    [0, 0, 0, 0],
    "WEBP",
    "VP8 ",
    [0, 0, 0, 0],
    [0, 0, 0],
    [0x9d, 0x01, 0x2a],
    le16(w),
    le16(h),
    [0, 0],
  );
const webpLossless = (w: number, h: number) => {
  const a = w - 1;
  const b = h - 1;
  return bytes(
    "RIFF",
    [0, 0, 0, 0],
    "WEBP",
    "VP8L",
    [0, 0, 0, 0],
    [0x2f],
    [a & 255, ((a >> 8) & 0x3f) | ((b & 3) << 6), (b >> 2) & 255, (b >> 10) & 0x0f],
    [0, 0],
  );
};
const webpExtended = (w: number, h: number) =>
  bytes(
    "RIFF",
    [0, 0, 0, 0],
    "WEBP",
    "VP8X",
    [10, 0, 0, 0],
    [0, 0, 0, 0],
    le24(w - 1),
    le24(h - 1),
  );

describe("readImageInfo", () => {
  it("reads PNG, GIF, JPEG and the three WebP kinds", () => {
    expect(readImageInfo(png(640, 480))).toEqual({
      contentType: "image/png",
      width: 640,
      height: 480,
    });
    expect(readImageInfo(gif(10, 20))).toEqual({ contentType: "image/gif", width: 10, height: 20 });
    expect(readImageInfo(gif(10, 20, "GIF87a"))?.contentType).toBe("image/gif");
    expect(readImageInfo(jpeg(1200, 800))).toEqual({
      contentType: "image/jpeg",
      width: 1200,
      height: 800,
    });
    expect(readImageInfo(jpeg(300, 200, 0xc2))).toEqual({
      contentType: "image/jpeg",
      width: 300,
      height: 200,
    });
    expect(readImageInfo(webpLossy(321, 123))).toEqual({
      contentType: "image/webp",
      width: 321,
      height: 123,
    });
    expect(readImageInfo(webpLossless(2000, 1500))).toEqual({
      contentType: "image/webp",
      width: 2000,
      height: 1500,
    });
    expect(readImageInfo(webpExtended(4000, 3000))).toEqual({
      contentType: "image/webp",
      width: 4000,
      height: 3000,
    });
  });

  it("goes by the bytes, not by any name", () => {
    expect(
      readImageInfo(bytes("<svg xmlns='http://www.w3.org/2000/svg' onload='alert(1)'></svg>")),
    ).toBeNull();
    expect(readImageInfo(bytes("<html><script>alert(1)</script></html>"))).toBeNull();
    expect(readImageInfo(bytes("GIF89a"))).toBeNull();
    expect(readImageInfo(new Uint8Array(0))).toBeNull();
    expect(readImageInfo(new Uint8Array(100))).toBeNull();
  });

  it("refuses a file that stops early or has a broken frame", () => {
    const whole = png(10, 10);
    expect(readImageInfo(whole.slice(0, 20))).toBeNull();
    expect(readImageInfo(jpeg(10, 10).slice(0, 12))).toBeNull();
    // A JPEG segment that says its length is 0 would loop forever if it were not checked.
    expect(readImageInfo(bytes([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0]))).toBeNull();
    expect(readImageInfo(bytes([0xff, 0xd8, 0x00, 0x00, 0x00, 0x00]))).toBeNull();
  });

  it("refuses sizes that are zero or beyond belief", () => {
    expect(readImageInfo(png(0, 10))).toBeNull();
    expect(readImageInfo(png(10, 0))).toBeNull();
    expect(readImageInfo(png(MAX_SIDE + 1, 10))).toBeNull();
    expect(readImageInfo(png(MAX_SIDE, MAX_SIDE))).toBeNull();
    expect(readImageInfo(png(4000, 4000))).not.toBeNull();
    expect(readImageInfo(png(4_294_967_295, 4_294_967_295))).toBeNull();
  });
});
