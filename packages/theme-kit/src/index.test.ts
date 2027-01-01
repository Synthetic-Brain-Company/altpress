import { describe, expect, it } from "vitest";
import { contrastRatio, escapeHtml, MIN_TEXT_CONTRAST, shortDate } from "./index";

describe("contrastRatio", () => {
  it("is 21 for black on white and 1 for the same colour", () => {
    expect(contrastRatio("#000000", "#FFFFFF")).toBeCloseTo(21, 5);
    expect(contrastRatio("#FFFFFF", "#000000")).toBeCloseTo(21, 5);
    expect(contrastRatio("#777777", "#777777")).toBeCloseTo(1, 5);
  });

  it("gives the known WCAG number for a middle grey (#767676 on white is 4.54)", () => {
    expect(contrastRatio("#767676", "#FFFFFF")).toBeCloseTo(4.54, 2);
    expect(contrastRatio("#767676", "#FFFFFF")).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
    expect(contrastRatio("#777777", "#FFFFFF")).toBeLessThan(MIN_TEXT_CONTRAST + 0.01);
    expect(contrastRatio("#808080", "#FFFFFF")).toBeLessThan(MIN_TEXT_CONTRAST);
  });

  it("refuses text that is not a #rrggbb colour", () => {
    expect(() => contrastRatio("red" as never, "#FFFFFF")).toThrow("Not a #rrggbb colour");
    expect(() => contrastRatio("#FFF" as never, "#FFFFFF")).toThrow();
  });
});

describe("escapeHtml", () => {
  it("escapes the five characters that can open a tag or leave a quote", () => {
    expect(escapeHtml(`<b onclick="x">Tom & 'Jerry'</b>`)).toBe(
      "&#60;b onclick=&#34;x&#34;&#62;Tom &#38; &#39;Jerry&#39;&#60;/b&#62;",
    );
  });
  it("leaves plain text alone", () => {
    expect(escapeHtml("A quiet page")).toBe("A quiet page");
  });
});

describe("shortDate", () => {
  it("writes day, short month and year in UTC", () => {
    expect(shortDate("2026-12-18T00:00:00.000Z")).toBe("18 Dec 2026");
    expect(shortDate("2026-01-05T23:59:59.000Z")).toBe("5 Jan 2026");
  });
  it("gives back the fallback for a date it cannot read", () => {
    expect(shortDate("not a date", "soon")).toBe("soon");
  });
});
