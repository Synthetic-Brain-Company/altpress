import { generateId as coreGenerateId } from "@altpress/ids";
import { describe, expect, it } from "vitest";
import { generateId } from "./ids.ts";

describe("the ID maker of the setup command", () => {
  it("makes the same kind of ID as the rest of AltPress", () => {
    const mine = generateId("usr");
    const theirs = coreGenerateId("usr");
    expect(mine).toMatch(/^usr_[0-9A-Za-z]{24}$/);
    expect(theirs).toMatch(/^usr_[0-9A-Za-z]{24}$/);
    expect(mine.length).toBe(theirs.length);
  });

  it("makes a new ID each time and uses the whole alphabet", () => {
    const seen = new Set<string>();
    const letters = new Set<string>();
    for (let i = 0; i < 400; i++) {
      const id = generateId("ver");
      seen.add(id);
      for (const letter of id.slice(4)) letters.add(letter);
    }
    expect(seen.size).toBe(400);
    expect(letters.size).toBe(62);
  });

  it("refuses a prefix that is not 3 lowercase letters", () => {
    for (const bad of ["us", "usrs", "USR", "us1", ""]) {
      expect(() => generateId(bad)).toThrow(/3 lowercase letters/);
    }
  });
});
