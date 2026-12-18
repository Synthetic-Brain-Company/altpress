import { afterEach, describe, expect, it, vi } from "vitest";
import { addTag, MAX_TAGS, removeTag, slugOf, tagsApi, tagsLeft, tagsSummary } from "./tags";

afterEach(() => vi.unstubAllGlobals());

describe("addTag", () => {
  it("adds a name, cleaned up", () => {
    expect(addTag([], "  Home   loans ")).toEqual({ tags: ["Home loans"] });
    expect(addTag(["a"], "#Money,")).toEqual({ tags: ["a", "Money"] });
  });

  it("does nothing for an empty box and keeps a tag that is there once", () => {
    expect(addTag(["a"], "   ")).toEqual({ tags: ["a"] });
    expect(addTag(["Rent"], "rent")).toEqual({ tags: ["Rent"] });
    expect(addTag(["Home loans"], "home-loans")).toEqual({ tags: ["Home loans"] });
  });

  it("refuses a 6th tag, a long name and a name with no letter or number", () => {
    const five = ["a1", "b2", "c3", "d4", "e5"];
    expect(five).toHaveLength(MAX_TAGS);
    expect(addTag(five, "f6")).toEqual({
      problem: "A post can have up to 5 tags. Remove one first.",
    });
    // A tag that is already there is still fine when the list is full.
    expect(addTag(five, "A1")).toEqual({ tags: five });
    expect(addTag([], "x".repeat(41))).toEqual({
      problem: "A tag can be at most 40 characters.",
    });
    expect(addTag([], "x".repeat(40))).toEqual({ tags: ["x".repeat(40)] });
    expect(addTag([], "!!!")).toEqual({ problem: "A tag needs at least one letter or number." });
  });

  it("does not change the list it was given", () => {
    const list = ["a"];
    addTag(list, "b");
    expect(list).toEqual(["a"]);
  });
});

describe("the other helpers", () => {
  it("makes the same address as the server", () => {
    expect(slugOf("Home Loans")).toBe("home-loans");
    expect(slugOf("भारत")).toBe("भारत");
    expect(slugOf("Café!")).toBe("café");
  });

  it("removes one tag by name", () => {
    expect(removeTag(["a", "b", "c"], "b")).toEqual(["a", "c"]);
    expect(removeTag(["a"], "z")).toEqual(["a"]);
  });

  it("shows the first tag and the number of the rest", () => {
    expect(tagsSummary([])).toEqual({ first: null, more: 0 });
    expect(tagsSummary([{ name: "A" }])).toEqual({ first: "A", more: 0 });
    expect(tagsSummary([{ name: "A" }, { name: "B" }, { name: "C" }])).toEqual({
      first: "A",
      more: 2,
    });
  });

  it("says how many tags are left", () => {
    expect(tagsLeft(0)).toBe("5 more tags allowed.");
    expect(tagsLeft(4)).toBe("1 more tag allowed.");
    expect(tagsLeft(5)).toBe("You have used all 5 tags.");
  });
});

describe("tagsApi", () => {
  it("saves the names with a PATCH to the post", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response(JSON.stringify({ tags: [] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });
    await tagsApi.save("pst_x", ["a", "b"]);
    expect(calls[0]?.url).toBe("/api/v1/posts/pst_x");
    expect(calls[0]?.init.method).toBe("PATCH");
    expect(JSON.parse(String(calls[0]?.init.body))).toEqual({ tags: ["a", "b"] });
  });

  it("lists the tags", async () => {
    vi.stubGlobal("fetch", async (url: string) => {
      expect(url).toBe("/api/v1/tags");
      return new Response(JSON.stringify({ data: [] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });
    expect(await tagsApi.list()).toEqual({ data: [] });
  });
});
