import { readdirSync, readFileSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";

// The Margin fonts (D-149): free fonts, the licence next to them, and a small total weight.
const dir = new URL("../packages/theme-margin/fonts/", import.meta.url);
const files = readdirSync(dir);
const fonts = files.filter((name) => name.endsWith(".woff2")).sort();

describe("Margin fonts", () => {
  it("ships three fonts, each with its licence text next to it", () => {
    expect(fonts).toEqual(["inter.woff2", "source-serif-4-italic.woff2", "source-serif-4.woff2"]);
    for (const name of ["OFL-inter.txt", "OFL-source-serif-4.txt"]) {
      expect(files, name).toContain(name);
      expect(readFileSync(new URL(name, dir), "utf8")).toMatch(
        /SIL OPEN FONT LICENSE Version 1\.1/,
      );
    }
  });

  it("are real woff2 files and together under 72 KB", () => {
    let total = 0;
    for (const name of fonts) {
      expect(readFileSync(new URL(name, dir)).subarray(0, 4).toString("latin1"), name).toBe("wOF2");
      total += statSync(new URL(name, dir)).size;
    }
    expect(total).toBeLessThan(72 * 1024);
  });

  it("are the files the theme CSS asks for, and no others", () => {
    const css = readFileSync(
      new URL("../packages/theme-margin/src/css.ts", import.meta.url),
      "utf8",
    );
    for (const name of fonts) expect(css, name).toContain(name);
    expect((css.match(/@font-face/g) ?? []).length).toBe(3);
  });
});
