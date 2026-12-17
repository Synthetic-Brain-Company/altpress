import { describe, expect, it } from "vitest";
import { generateId } from "./index";

describe("generateId", () => {
  it("returns the prefix, an underscore and 24 characters", () => {
    expect(generateId("pst")).toMatch(/^pst_[0-9A-Za-z]{24}$/);
  });

  it("never uses _ or - in the random part", () => {
    for (let i = 0; i < 2000; i++) {
      expect(generateId("usr").slice(4)).not.toMatch(/[_-]/);
    }
  });

  it("makes 10,000 different IDs", () => {
    const ids = new Set<string>();
    for (let i = 0; i < 10_000; i++) ids.add(generateId("sub"));
    expect(ids.size).toBe(10_000);
  });

  it("rejects a prefix that is not 3 lowercase letters", () => {
    expect(() => generateId("")).toThrow();
    expect(() => generateId("PST")).toThrow();
    expect(() => generateId("post")).toThrow();
    expect(() => generateId("p_t")).toThrow();
  });
});
