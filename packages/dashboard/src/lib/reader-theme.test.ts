import { describe, expect, it } from "vitest";
import type { SiteDesign } from "./settings-api";
import { designChanged, designDiff, READER_THEMES } from "./site-design";

const saved: SiteDesign = {
  readerTheme: "margin",
  theme: "paper",
  accent: "indigo",
  headings: "serif",
  tagline: "",
  showSignup: true,
  showTopics: true,
  showReadingTime: false,
};

describe("the reader theme choice", () => {
  it("offers Margin first and Concrete second, each with a line that says what it is like", () => {
    expect(READER_THEMES.map((theme) => theme.id)).toEqual(["margin", "concrete"]);
    for (const theme of READER_THEMES) {
      expect(theme.label.length).toBeGreaterThan(0);
      expect(theme.about.length).toBeGreaterThan(10);
      expect(theme.about).not.toContain("\u2014");
    }
  });

  it("sends only the theme when only the theme changed", () => {
    const form = { ...saved, readerTheme: "concrete" as const };
    expect(designChanged(saved, form)).toBe(true);
    expect(designDiff(saved, form)).toEqual({ readerTheme: "concrete" });
  });

  it("does not send the older theme field when the owner picks a reader theme", () => {
    expect(designDiff(saved, { ...saved, readerTheme: "concrete" })).not.toHaveProperty("theme");
  });
});
