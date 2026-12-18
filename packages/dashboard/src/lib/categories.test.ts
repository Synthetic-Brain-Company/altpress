import { afterEach, describe, expect, it, vi } from "vitest";
import {
  canMakeCategories,
  categoriesApi,
  categoryToSend,
  categoryValue,
  cleanCategoryName,
} from "./categories";

afterEach(() => vi.unstubAllGlobals());

function fake(answer: unknown) {
  const calls: { url: string; init: RequestInit }[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(JSON.stringify(answer), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  });
  return calls;
}

describe("the category box", () => {
  it("maps a category to a value and back", () => {
    expect(categoryValue(null)).toBe("");
    expect(categoryValue({ id: "cat_a", name: "A", slug: "a" })).toBe("cat_a");
    expect(categoryToSend("")).toBeNull();
    expect(categoryToSend("cat_a")).toBe("cat_a");
  });

  it("cleans a new name the way the server does", () => {
    expect(cleanCategoryName("  Home   loans ")).toBe("Home loans");
    expect(cleanCategoryName("   ")).toBe("");
  });

  it("lets only an Owner or an Editor make categories", () => {
    expect(canMakeCategories("owner")).toBe(true);
    expect(canMakeCategories("editor")).toBe(true);
    for (const other of ["author", "reader", "", undefined, null, 5]) {
      expect(canMakeCategories(other), String(other)).toBe(false);
    }
  });
});

describe("the category calls", () => {
  it("lists from /api/v1/categories", async () => {
    const calls = fake({ data: [] });
    await categoriesApi.list();
    expect(calls[0]?.url).toBe("/api/v1/categories");
  });

  it("makes a category with POST and the name", async () => {
    const calls = fake({ id: "cat_a", name: "Money", slug: "money" });
    await categoriesApi.create("Money");
    expect(calls[0]?.url).toBe("/api/v1/categories");
    expect(calls[0]?.init.method).toBe("POST");
    expect(JSON.parse(String(calls[0]?.init.body))).toEqual({ name: "Money" });
  });

  it("puts a post in a category, or takes it out with null", async () => {
    const calls = fake({ category: null });
    await categoriesApi.save("pst_a", "cat_a");
    await categoriesApi.save("pst_a", null);
    expect(calls[0]?.url).toBe("/api/v1/posts/pst_a");
    expect(calls[0]?.init.method).toBe("PATCH");
    expect(JSON.parse(String(calls[0]?.init.body))).toEqual({ categoryId: "cat_a" });
    expect(JSON.parse(String(calls[1]?.init.body))).toEqual({ categoryId: null });
  });
});
