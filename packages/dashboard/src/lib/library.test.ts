import { describe, expect, it } from "vitest";
import { allItems, type LibraryItem, libraryApi, pictureMeta, sizeLabel } from "./library";

const item = (id: string): LibraryItem => ({
  id,
  url: `/media/${id}`,
  filename: `${id}.png`,
  contentType: "image/png",
  size: 1536,
  width: 1600,
  height: 900,
  createdAt: "2026-12-18T10:00:00Z",
});

describe("sizeLabel", () => {
  it("uses bytes, KB and MB with one decimal", () => {
    expect(sizeLabel(0)).toBe("0 B");
    expect(sizeLabel(800)).toBe("800 B");
    expect(sizeLabel(1023)).toBe("1023 B");
    expect(sizeLabel(1024)).toBe("1.0 KB");
    expect(sizeLabel(1536)).toBe("1.5 KB");
    expect(sizeLabel(1024 * 1024)).toBe("1.0 MB");
    expect(sizeLabel(2.5 * 1024 * 1024)).toBe("2.5 MB");
  });
});

describe("pictureMeta", () => {
  it("says the size in pixels and the file size", () => {
    expect(pictureMeta(item("a"))).toBe("1600 × 900 · 1.5 KB");
  });
});

describe("allItems", () => {
  it("joins the pages in order, and handles no pages", () => {
    expect(allItems(undefined)).toEqual([]);
    expect(
      allItems([
        { data: [item("a"), item("b")], nextCursor: "x" },
        { data: [item("c")], nextCursor: null },
      ]).map((picture) => picture.id),
    ).toEqual(["a", "b", "c"]);
  });
});

describe("libraryApi.list", () => {
  it("asks for a page size and a cursor", async () => {
    const urls: string[] = [];
    const real = globalThis.fetch;
    globalThis.fetch = (async (url: string) => {
      urls.push(url);
      return new Response(JSON.stringify({ data: [], nextCursor: null }), { status: 200 });
    }) as typeof fetch;
    try {
      await libraryApi.list(null);
      await libraryApi.list("abc", 12);
    } finally {
      globalThis.fetch = real;
    }
    expect(urls).toEqual(["/api/v1/media?limit=24", "/api/v1/media?limit=12&cursor=abc"]);
  });
});
