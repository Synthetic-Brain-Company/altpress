import { describe, expect, it } from "vitest";
import { CoreError } from "./errors";
import { checkedTagName, checkedTags, MAX_TAGS_PER_POST, tagSlug } from "./tags";

describe("tagSlug", () => {
  it("makes one address from names that differ only in case, spaces and marks", () => {
    expect(tagSlug("Home Loans")).toBe("home-loans");
    expect(tagSlug("  home   loans!! ")).toBe("home-loans");
    expect(tagSlug("HOME-LOANS")).toBe("home-loans");
  });

  it("keeps letters and numbers of any script, with their vowel signs", () => {
    expect(tagSlug("भारत")).toBe("भारत");
    expect(tagSlug("किताबें 2026")).toBe("किताबें-2026");
    expect(tagSlug("Café")).toBe("café");
  });

  it("gives nothing for a name with no letter or number", () => {
    expect(tagSlug("!!! ---")).toBe("");
    expect(tagSlug("😀")).toBe("");
  });
});

describe("checkedTags", () => {
  it("returns names cleaned up, once per address, in order", () => {
    expect(checkedTags(["B", " a  b ", "A B", "c"]).map((tag) => tag.name)).toEqual([
      "B",
      "a b",
      "c",
    ]);
  });

  it("allows 5 and refuses 6, counting an address once", () => {
    expect(checkedTags(["1", "2", "3", "4", "5"])).toHaveLength(MAX_TAGS_PER_POST);
    expect(() => checkedTags(["1", "2", "3", "4", "5", "6"])).toThrow(CoreError);
    expect(checkedTags(["1", "2", "3", "4", "5", "5", "1"])).toHaveLength(5);
  });

  it("refuses what is not a list of names", () => {
    for (const bad of ["a", null, undefined, {}, [1], [""], ["  "], [["a"]]]) {
      expect(() => checkedTags(bad), JSON.stringify(bad)).toThrow(CoreError);
    }
  });

  it("says which field is wrong", () => {
    try {
      checkedTags(["1", "2", "3", "4", "5", "6"]);
    } catch (error) {
      expect(error).toMatchObject({ code: "invalid_input", field: "tags" });
    }
    expect(() => checkedTagName("x".repeat(41))).toThrow(/at most 40/);
  });
});
