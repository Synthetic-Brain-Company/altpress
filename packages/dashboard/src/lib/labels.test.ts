import { afterEach, describe, expect, it, vi } from "vitest";
import {
  canManageLabels,
  checkRename,
  cleanLabelName,
  deleteWarning,
  type Label,
  labelAddress,
  labelsApi,
  MAX_LABEL_LENGTH,
} from "./labels";

afterEach(() => vi.unstubAllGlobals());

function fake(answer: unknown, status = 200) {
  const calls: { url: string; init: RequestInit }[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(status === 204 ? null : JSON.stringify(answer), {
      status,
      headers: { "content-type": "application/json" },
    });
  });
  return calls;
}

const label: Label = { id: "tag_abc", name: "Home loans", slug: "home-loans", postCount: 3 };

describe("the labels API", () => {
  it("lists tags and categories from their own routes", async () => {
    const tags = fake({ data: [label] });
    expect(await labelsApi("tag").list()).toEqual([label]);
    expect(tags[0]?.url).toBe("/api/v1/tags");
    const categories = fake({ data: [] });
    await labelsApi("category").list();
    expect(categories[0]?.url).toBe("/api/v1/categories");
  });

  it("renames with a PATCH and the new name only", async () => {
    const calls = fake({ id: "cat_x", name: "Money", slug: "money" });
    await labelsApi("category").rename("cat_x", "Money");
    expect(calls[0]?.url).toBe("/api/v1/categories/cat_x");
    expect(calls[0]?.init.method).toBe("PATCH");
    expect(JSON.parse(String(calls[0]?.init.body))).toEqual({ name: "Money" });
  });

  it("deletes with a DELETE and no body", async () => {
    const calls = fake(null, 204);
    await labelsApi("tag").remove("tag_abc");
    expect(calls[0]?.url).toBe("/api/v1/tags/tag_abc");
    expect(calls[0]?.init.method).toBe("DELETE");
    expect(calls[0]?.init.body).toBeUndefined();
  });

  it("puts an ID safely in the address", async () => {
    const calls = fake(null, 204);
    await labelsApi("tag").remove("a/b?c");
    expect(calls[0]?.url).toBe("/api/v1/tags/a%2Fb%3Fc");
  });
});

describe("who may change labels", () => {
  it("is the Owner and the Editor only", () => {
    expect(canManageLabels("owner")).toBe(true);
    expect(canManageLabels("editor")).toBe(true);
    for (const other of ["author", "reader", "", undefined, null, 1, "Owner"]) {
      expect(canManageLabels(other), String(other)).toBe(false);
    }
  });
});

describe("a new name", () => {
  it("is cleaned the way the server does it", () => {
    expect(cleanLabelName("  Home   loans ")).toBe("Home loans");
  });

  it("sends nothing when the name did not change", () => {
    expect(checkRename("tag", label, "Home loans")).toEqual({ ok: false, problem: null });
    expect(checkRename("tag", label, "  Home   loans  ")).toEqual({ ok: false, problem: null });
  });

  it("says when the address moves", () => {
    expect(checkRename("tag", label, "Mortgages")).toEqual({
      ok: true,
      name: "Mortgages",
      addressChanges: true,
    });
  });

  it("says the address stays when only the letters' case changes", () => {
    expect(checkRename("tag", label, "Home Loans")).toEqual({
      ok: true,
      name: "Home Loans",
      addressChanges: false,
    });
  });

  it("refuses an empty name, a name with no letters, and one that is too long", () => {
    const empty = checkRename("category", label, "   ");
    expect(empty).toEqual({ ok: false, problem: "Type a name for the category." });
    const symbols = checkRename("tag", label, "!!! ???");
    expect(symbols).toEqual({ ok: false, problem: "A tag needs at least one letter or number." });
    const long = checkRename("tag", label, "x".repeat(MAX_LABEL_LENGTH + 1));
    expect(long).toEqual({ ok: false, problem: "A tag can be at most 40 characters." });
    expect(checkRename("tag", label, "x".repeat(MAX_LABEL_LENGTH)).ok).toBe(true);
  });
});

describe("the words around a delete", () => {
  it("shows the public page of a label", () => {
    expect(labelAddress("tag", "home-loans")).toBe("/tag/home-loans");
    expect(labelAddress("category", "money")).toBe("/category/money");
  });

  it("says how many posts lose it, and that the posts stay", () => {
    expect(deleteWarning("tag", { ...label, postCount: 0 })).toContain("No post uses it.");
    expect(deleteWarning("tag", { ...label, postCount: 1 })).toContain("It comes off 1 post.");
    const many = deleteWarning("category", { ...label, postCount: 12 });
    expect(many).toContain("It comes off 12 posts.");
    expect(many).toContain("The posts stay.");
    expect(many).toContain("/category/home-loans stops working");
    expect(many).toContain("“Home loans”");
  });
});
