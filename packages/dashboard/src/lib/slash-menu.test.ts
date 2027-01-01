import { describe, expect, it } from "vitest";
import { BLOCKS, filterBlocks, slashQuery } from "./slash-menu";

// The "/" menu opens when a writer types "/" at the start of an empty line, and narrows as they
// keep typing. These are the rules for when it is open and what it lists.

describe("slashQuery", () => {
  it("opens for a slash alone, and gives what was typed after it", () => {
    expect(slashQuery("/")).toBe("");
    expect(slashQuery("/head")).toBe("head");
    expect(slashQuery("/Small head")).toBe("Small head");
  });

  it("stays shut when the line is not only a slash command", () => {
    expect(slashQuery("")).toBeNull();
    expect(slashQuery("hello")).toBeNull();
    expect(slashQuery("hello /")).toBeNull();
    expect(slashQuery("//")).toBeNull();
    expect(slashQuery("/a.b")).toBeNull();
  });

  it("shuts after too many letters, so a path someone types is left alone", () => {
    expect(slashQuery(`/${"a".repeat(21)}`)).toBeNull();
    expect(slashQuery(`/${"a".repeat(20)}`)).toBe("a".repeat(20));
  });
});

describe("filterBlocks", () => {
  it("lists every block when nothing is typed", () => {
    expect(filterBlocks("")).toEqual(BLOCKS);
  });

  it("narrows by the words of the label, in any letter case", () => {
    expect(filterBlocks("HEAD").map((block) => block.id)).toEqual(["heading", "small-heading"]);
    expect(filterBlocks("list").map((block) => block.id)).toEqual([
      "bullets",
      "numbers",
      "task-list",
    ]);
  });

  it("also finds a block by a word a writer may use for it", () => {
    expect(filterBlocks("h2").map((block) => block.id)).toEqual(["heading"]);
    expect(filterBlocks("photo").map((block) => block.id)).toEqual(["picture"]);
    expect(filterBlocks("line").map((block) => block.id)).toContain("divider");
    expect(filterBlocks("todo").map((block) => block.id)).toEqual(["task-list"]);
    expect(filterBlocks("grid").map((block) => block.id)).toEqual(["table"]);
    expect(filterBlocks("warning").map((block) => block.id)).toEqual(["callout"]);
  });

  it("gives an empty list when nothing matches", () => {
    expect(filterBlocks("zzz")).toEqual([]);
  });

  it("has a unique id and a short hint for every block", () => {
    const ids = BLOCKS.map((block) => block.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const block of BLOCKS) {
      expect(block.label).not.toBe("");
      expect(block.hint).not.toBe("");
    }
  });
});
