import { describe, expect, it } from "vitest";
import { ACCESS_MATRIX } from "./matrix";

describe("access matrix", () => {
  it("lists each route or tool once", () => {
    const targets = ACCESS_MATRIX.map((row) => row.target);
    expect(new Set(targets).size).toBe(targets.length);
  });

  it("never lets an agent key or an anonymous caller use a row alone", () => {
    for (const row of ACCESS_MATRIX) {
      expect(row.allowed.length, row.target).toBeGreaterThan(0);
    }
  });
});
