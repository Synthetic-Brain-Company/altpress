import { describe, expect, it } from "vitest";
import type { SiteDesign } from "./settings-api";
import { accentColor, designChanged, designDiff } from "./site-design";

const saved: SiteDesign = {
  readerTheme: "margin",
  theme: "paper",
  accent: "indigo",
  headings: "serif",
  tagline: "Notes",
  showSignup: true,
  showTopics: true,
  showReadingTime: false,
};

describe("designDiff", () => {
  it("is empty when nothing changed", () => {
    expect(designDiff(saved, { ...saved })).toEqual({});
    expect(designChanged(saved, { ...saved })).toBe(false);
  });

  it("holds only the fields that changed", () => {
    const form = { ...saved, theme: "ledger" as const, showReadingTime: true };
    expect(designDiff(saved, form)).toEqual({ theme: "ledger", showReadingTime: true });
    expect(designChanged(saved, form)).toBe(true);
  });

  it("notices a change that turns a box off", () => {
    expect(designDiff(saved, { ...saved, showSignup: false })).toEqual({ showSignup: false });
  });
});

describe("accentColor", () => {
  it("gives each accent its own colour", () => {
    const colors = (["indigo", "teal", "red", "brown", "ink"] as const).map(accentColor);
    expect(new Set(colors).size).toBe(5);
  });
});
