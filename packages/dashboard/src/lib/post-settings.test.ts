import { afterEach, describe, expect, it, vi } from "vitest";
import {
  authorToSend,
  authorValue,
  cleanAddress,
  lengthHint,
  postSettingsApi,
  saveSeoField,
} from "./post-settings";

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

describe("the author box", () => {
  it("maps a person to a value and back", () => {
    expect(authorValue(null)).toBe("");
    expect(authorValue({ id: "usr_a", name: "A" })).toBe("usr_a");
    expect(authorToSend("")).toBeNull();
    expect(authorToSend("usr_a")).toBe("usr_a");
  });
});

describe("postSettingsApi", () => {
  it("saves a cover, and takes it off with null", async () => {
    const calls = fake({ cover: null });
    await postSettingsApi.saveCover("pst_x", "med_y");
    await postSettingsApi.saveCover("pst_x", null);
    expect(calls.map((c) => [c.url, c.init.method])).toEqual([
      ["/api/v1/posts/pst_x", "PATCH"],
      ["/api/v1/posts/pst_x", "PATCH"],
    ]);
    expect(calls.map((c) => JSON.parse(String(c.init.body)))).toEqual([
      { coverMediaId: "med_y" },
      { coverMediaId: null },
    ]);
  });

  it("saves an author, and shows none with null", async () => {
    const calls = fake({ author: null });
    await postSettingsApi.saveAuthor("pst_x", "usr_a");
    await postSettingsApi.saveAuthor("pst_x", null);
    expect(calls.map((c) => JSON.parse(String(c.init.body)))).toEqual([
      { authorId: "usr_a" },
      { authorId: null },
    ]);
  });

  it("lists the team", async () => {
    const calls = fake({ data: [{ id: "usr_a", name: "A" }] });
    expect(await postSettingsApi.authors()).toEqual({ data: [{ id: "usr_a", name: "A" }] });
    expect(calls[0]?.url).toBe("/api/v1/authors");
  });
});

describe("the search fields", () => {
  it("saves one field at a time with a PATCH", async () => {
    const calls = fake({ seoTitle: "T", seoDescription: "", slug: "s" });
    await saveSeoField("pst_x", "seoTitle", "T");
    await saveSeoField("pst_x", "slug", "new-one");
    expect(calls.map((c) => [c.url, c.init.method])).toEqual([
      ["/api/v1/posts/pst_x", "PATCH"],
      ["/api/v1/posts/pst_x", "PATCH"],
    ]);
    expect(calls.map((c) => JSON.parse(String(c.init.body)))).toEqual([
      { seoTitle: "T" },
      { slug: "new-one" },
    ]);
  });

  it("makes a safe address out of what was typed", () => {
    expect(cleanAddress("  Rent in March!  ")).toBe("rent-in-march");
    expect(cleanAddress("Café --- au lait")).toBe("cafe-au-lait");
    expect(cleanAddress("a/b\\c")).toBe("a-b-c");
    expect(cleanAddress("!!!")).toBe("");
    expect(cleanAddress("x".repeat(80))).toHaveLength(60);
    expect(cleanAddress(`${"x".repeat(59)} yy`)).toBe("x".repeat(59));
  });

  it("says how long the text is", () => {
    expect(lengthHint(0, 60)).toBe("0 characters. About 60 show best in search.");
    expect(lengthHint(1, 160)).toBe("1 character. About 160 show best in search.");
  });
});
