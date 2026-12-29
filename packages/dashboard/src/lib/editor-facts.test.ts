import { describe, expect, it } from "vitest";
import { factsPosition } from "./editor";

const base = { placed: true, to: 12, depth: 1, afterTopBlock: 20, docSize: 100 };

describe("factsPosition", () => {
  it("goes at the end when the writer has not put the cursor in the text", () => {
    expect(factsPosition({ ...base, placed: false })).toEqual({ position: 100, at: "end" });
  });

  it("goes after the block that holds the cursor, so a paragraph is not split", () => {
    expect(factsPosition(base)).toEqual({ position: 20, at: "cursor" });
  });

  it("goes after the whole top-level block when the cursor is deep in a list", () => {
    expect(factsPosition({ ...base, depth: 4, afterTopBlock: 40 })).toEqual({
      position: 40,
      at: "cursor",
    });
  });

  it("goes where the cursor is when it is between blocks", () => {
    expect(factsPosition({ ...base, depth: 0, to: 33 })).toEqual({ position: 33, at: "cursor" });
  });

  it("never goes past the end of the text", () => {
    expect(factsPosition({ ...base, afterTopBlock: 140 })).toEqual({
      position: 100,
      at: "cursor",
    });
    expect(factsPosition({ ...base, depth: 0, to: 140 }).position).toBe(100);
  });

  it("uses the end of the selection, not its start", () => {
    expect(factsPosition({ ...base, depth: 0, to: 60 }).position).toBe(60);
  });
});
