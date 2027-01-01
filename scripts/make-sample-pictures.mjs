// Draws the four pictures of the sample post "A walk in the rain" (D-151) and writes them to
// packages/core/src/sample-pictures.ts as text, so setup needs no picture files and no download.
//
//   node scripts/make-sample-pictures.mjs
//
// The pictures are simple landscapes made from flat colours, so they are ours and have no licence
// to trace. Nothing random is used: the same script always makes the same bytes, and a test
// (`scripts/sample-pictures.test.mjs`) checks that the file in the repo matches this script.
import { writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";

export const WIDTH = 1200;
export const HEIGHT = 800;

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(bytes) {
  let c = 0xffffffff;
  for (const byte of bytes) c = (CRC_TABLE[(c ^ byte) & 0xff] ?? 0) ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  for (let i = 0; i < 4; i += 1) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

/** A picture with at most 256 colours. Drawing writes a colour number into each pixel. */
class Canvas {
  constructor() {
    this.pixels = new Uint8Array(WIDTH * HEIGHT);
    this.palette = [];
  }

  colour(hex) {
    const found = this.palette.indexOf(hex);
    if (found !== -1) return found;
    if (this.palette.length >= 256) throw new Error("A picture can use 256 colours at most.");
    this.palette.push(hex);
    return this.palette.length - 1;
  }

  /** A colour between two colours. Steps keep the number of colours small. */
  mix(from, to, at) {
    const a = [1, 3, 5].map((i) => Number.parseInt(from.slice(i, i + 2), 16));
    const b = [1, 3, 5].map((i) => Number.parseInt(to.slice(i, i + 2), 16));
    return `#${a
      .map((v, i) =>
        Math.round(v + ((b[i] ?? 0) - v) * at)
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")}`;
  }

  /** Rows from `top` to `bottom`, fading from one colour to another in a few bands. */
  sky(top, bottom, from, to, bands = 28) {
    for (let y = top; y < bottom; y += 1) {
      const band = Math.floor(((y - top) / (bottom - top)) * bands) / (bands - 1);
      this.pixels.fill(this.colour(this.mix(from, to, band)), y * WIDTH, (y + 1) * WIDTH);
    }
  }

  rect(x0, y0, x1, y1, hex) {
    const c = this.colour(hex);
    for (let y = Math.max(0, y0); y < Math.min(HEIGHT, y1); y += 1) {
      this.pixels.fill(c, y * WIDTH + Math.max(0, x0), y * WIDTH + Math.min(WIDTH, x1));
    }
  }

  /** The ground under a curve: from `top(x)` down to the bottom of the picture. */
  hill(top, hex) {
    const c = this.colour(hex);
    for (let x = 0; x < WIDTH; x += 1) {
      for (let y = Math.max(0, Math.round(top(x))); y < HEIGHT; y += 1)
        this.pixels[y * WIDTH + x] = c;
    }
  }

  ellipse(cx, cy, rx, ry, hex) {
    const c = this.colour(hex);
    for (let y = Math.max(0, cy - ry); y <= Math.min(HEIGHT - 1, cy + ry); y += 1) {
      const span = rx * Math.sqrt(Math.max(0, 1 - ((y - cy) / ry) ** 2));
      for (
        let x = Math.max(0, Math.round(cx - span));
        x <= Math.min(WIDTH - 1, Math.round(cx + span));
        x += 1
      ) {
        this.pixels[y * WIDTH + x] = c;
      }
    }
  }

  /** A filled shape from its corners. Even-odd fill, one row at a time. */
  polygon(points, hex) {
    const c = this.colour(hex);
    const ys = points.map((p) => p[1]);
    for (let y = Math.max(0, Math.min(...ys)); y <= Math.min(HEIGHT - 1, Math.max(...ys)); y += 1) {
      const crossings = [];
      for (let i = 0; i < points.length; i += 1) {
        const [ax, ay] = points[i];
        const [bx, by] = points[(i + 1) % points.length];
        if ((ay <= y && by > y) || (by <= y && ay > y))
          crossings.push(ax + ((y - ay) / (by - ay)) * (bx - ax));
      }
      crossings.sort((p, q) => p - q);
      for (let i = 0; i + 1 < crossings.length; i += 2) {
        const from = Math.max(0, Math.round(crossings[i]));
        const to = Math.min(WIDTH, Math.round(crossings[i + 1]));
        if (to > from) this.pixels.fill(c, y * WIDTH + from, y * WIDTH + to);
      }
    }
  }

  /** Falling rain: short slanted strokes at places that come from a fixed recipe, not from chance. */
  rain(count, hex, seed, { length = 34, slant = 9, bottom = HEIGHT } = {}) {
    const c = this.colour(hex);
    let state = seed;
    const next = () => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return state / 2 ** 32;
    };
    for (let n = 0; n < count; n += 1) {
      const x0 = Math.floor(next() * (WIDTH + 80)) - 40;
      const y0 = Math.floor(next() * bottom);
      const long = length * (0.7 + next() * 0.6);
      for (let step = 0; step < long; step += 1) {
        const x = Math.round(x0 + (step / long) * slant);
        const y = Math.round(y0 + step);
        if (x >= 0 && x < WIDTH - 1 && y >= 0 && y < bottom) {
          this.pixels[y * WIDTH + x] = c;
          this.pixels[y * WIDTH + x + 1] = c;
        }
      }
    }
  }

  /** The picture as a PNG file with a colour table. */
  png() {
    const header = new Uint8Array(13);
    const view = new DataView(header.buffer);
    view.setUint32(0, WIDTH);
    view.setUint32(4, HEIGHT);
    header.set([8, 3, 0, 0, 0], 8);
    const table = new Uint8Array(this.palette.length * 3);
    this.palette.forEach((hex, i) => {
      for (let k = 0; k < 3; k += 1)
        table[i * 3 + k] = Number.parseInt(hex.slice(1 + k * 2, 3 + k * 2), 16);
    });
    const rows = new Uint8Array((WIDTH + 1) * HEIGHT);
    for (let y = 0; y < HEIGHT; y += 1)
      rows.set(this.pixels.subarray(y * WIDTH, (y + 1) * WIDTH), y * (WIDTH + 1) + 1);
    const parts = [
      Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10),
      chunk("IHDR", header),
      chunk("PLTE", table),
      chunk("IDAT", deflateSync(rows, { level: 9 })),
      chunk("IEND", new Uint8Array(0)),
    ];
    const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
    let at = 0;
    for (const part of parts) {
      out.set(part, at);
      at += part.length;
    }
    return out;
  }
}

/** A lane between two fields, in the rain. */
function lane() {
  const p = new Canvas();
  p.sky(0, 520, "#8e9aa6", "#d3d9dc");
  p.hill((x) => 430 + 40 * Math.sin(x / 190), "#a9b9a6");
  p.hill((x) => 500 + 55 * Math.sin(x / 260 + 2), "#7f9a7c");
  p.hill((x) => 570 + 30 * Math.sin(x / 140 + 1), "#5f7f60");
  p.polygon(
    [
      [470, 800],
      [590, 560],
      [650, 560],
      [880, 800],
    ],
    "#8d8a80",
  );
  p.polygon(
    [
      [540, 800],
      [610, 590],
      [630, 590],
      [760, 800],
    ],
    "#a7a398",
  );
  p.ellipse(640, 700, 90, 16, "#c7cfd2");
  p.rain(330, "#e9eef0", 11);
  return p.png();
}

/** Puddles on a wet path, with trees behind. */
function puddles() {
  const p = new Canvas();
  p.sky(0, 400, "#b4bcc2", "#e3e6e5");
  for (const [x, r] of [
    [120, 70],
    [300, 90],
    [520, 60],
    [760, 100],
    [980, 80],
    [1130, 60],
  ]) {
    p.ellipse(x, 380, r, r + 30, "#6f8c6a");
    p.ellipse(x + 20, 350, r - 20, r, "#84a07d");
  }
  p.rect(0, 400, WIDTH, HEIGHT, "#9b9891");
  p.polygon(
    [
      [0, 800],
      [330, 430],
      [870, 430],
      [1200, 800],
    ],
    "#7d7a73",
  );
  for (const [x, y, rx, ry] of [
    [420, 690, 220, 40],
    [800, 600, 150, 26],
    [610, 520, 90, 14],
  ]) {
    p.ellipse(x, y, rx, ry, "#c9d1d4");
    p.ellipse(x, y + 4, rx - 24, ry - 8, "#dfe4e5");
  }
  p.rain(300, "#f1f4f4", 23, { length: 30, slant: 7 });
  return p.png();
}

/** A small stone bridge over a stream. */
function bridge() {
  const p = new Canvas();
  p.sky(0, 470, "#9aa6b0", "#dde1e2");
  p.hill((x) => 380 + 60 * Math.sin(x / 230 + 0.5), "#8ea68b");
  p.hill((x) => 450 + 35 * Math.sin(x / 170 + 4), "#6b896a");
  p.rect(0, 520, WIDTH, HEIGHT, "#6f95a8");
  for (let y = 540; y < HEIGHT; y += 46)
    p.rect(((y * 7) % 260) + 20, y, ((y * 7) % 260) + 220, y + 5, "#9dbccb");
  p.polygon(
    [
      [230, 520],
      [230, 440],
      [970, 440],
      [970, 520],
    ],
    "#8a7f70",
  );
  p.ellipse(600, 520, 230, 120, "#8a7f70");
  p.ellipse(600, 520, 170, 86, "#6f95a8");
  p.rect(230, 428, 970, 446, "#a39886");
  p.rain(320, "#eef2f3", 37, { length: 32, slant: 8 });
  return p.png();
}

/** A house with a lit window, as the light goes. */
function window() {
  const p = new Canvas();
  p.sky(0, 560, "#2e3b5a", "#e7b58e", 34);
  p.hill((x) => 560 + 25 * Math.sin(x / 90), "#253049");
  p.polygon(
    [
      [120, 600],
      [120, 430],
      [330, 340],
      [540, 430],
      [540, 600],
    ],
    "#1b2438",
  );
  p.polygon(
    [
      [660, 600],
      [660, 470],
      [840, 400],
      [1020, 470],
      [1020, 600],
    ],
    "#1e283e",
  );
  p.rect(0, 600, WIDTH, HEIGHT, "#161d2e");
  p.rect(230, 470, 330, 570, "#f3c86b");
  p.rect(276, 470, 284, 570, "#1b2438");
  p.rect(230, 516, 330, 524, "#1b2438");
  p.rect(740, 520, 800, 580, "#e9b65c");
  p.rect(400, 690, 780, 720, "#2b3550");
  p.rain(220, "#8d9bb8", 41, { length: 26, slant: 6 });
  return p.png();
}

/** The four pictures, in the order the post uses them. */
export function drawPictures() {
  return [lane(), puddles(), bridge(), window()];
}

function base64(bytes) {
  return Buffer.from(bytes).toString("base64");
}

/** The text of `packages/core/src/sample-pictures.ts`. */
export function pictureModule() {
  const list = drawPictures().map((bytes) => `  "${base64(bytes)}",`);
  return `// Made by scripts/make-sample-pictures.mjs. Do not edit by hand: run the script again.
// Four simple drawn landscapes for the sample post "A walk in the rain" (D-151), as PNG files in
// base64. They are ours, so nothing is downloaded and no licence applies.

export const SAMPLE_PICTURE_SIZE = { width: ${WIDTH}, height: ${HEIGHT} } as const;

export const SAMPLE_PICTURES_BASE64: readonly string[] = [
${list.join("\n")}
];
`;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  writeFileSync(
    new URL("../packages/core/src/sample-pictures.ts", import.meta.url),
    pictureModule(),
  );
  console.log("Wrote packages/core/src/sample-pictures.ts");
}
