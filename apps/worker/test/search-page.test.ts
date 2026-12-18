import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { cacheKey, withEdgeCache } from "../src/edge-cache";
import { snippetParts } from "../src/reader";

describe("snippetParts", () => {
  it("splits a snippet at the marks and says which pieces matched", () => {
    expect(snippetParts("a \u0001needle\u0002 here")).toEqual([
      { text: "a ", hit: false },
      { text: "needle", hit: true },
      { text: " here", hit: false },
    ]);
    expect(snippetParts("\u0001one\u0002 \u0001two\u0002")).toEqual([
      { text: "one", hit: true },
      { text: " ", hit: false },
      { text: "two", hit: true },
    ]);
    expect(snippetParts("plain")).toEqual([{ text: "plain", hit: false }]);
    expect(snippetParts("")).toEqual([]);
  });

  it("keeps markup as plain text, so the page can print it as text", () => {
    const parts = snippetParts("<script>alert(1)</script> \u0001<b>x</b>\u0002");
    expect(parts).toEqual([
      { text: "<script>alert(1)</script> ", hit: false },
      { text: "<b>x</b>", hit: true },
    ]);
  });

  it("drops other control characters but keeps new lines, tabs and any language", () => {
    expect(snippetParts("a\u0000b\u0007c\u001bd\u007fe\nf\tg")).toEqual([
      { text: "abcde\nf\tg", hit: false },
    ]);
    expect(snippetParts("\u0001नमस्ते\u0002 दुनिया")).toEqual([
      { text: "नमस्ते", hit: true },
      { text: " दुनिया", hit: false },
    ]);
  });

  it("handles a mark that is never closed", () => {
    expect(snippetParts("a \u0001b")).toEqual([
      { text: "a ", hit: false },
      { text: "b", hit: true },
    ]);
  });
});

describe("the page cache and /search", () => {
  function setup() {
    const calls: string[] = [];
    const waiting: Promise<unknown>[] = [];
    const ctx = {
      waitUntil: (p: Promise<unknown>) => waiting.push(p),
      passThroughOnException() {},
    } as unknown as ExecutionContext;
    const cached = withEdgeCache(
      (request) => {
        calls.push(new URL(request.url).search);
        return new Response(`<p>${new URL(request.url).search}</p>`, { status: 200 });
      },
      async () => 1,
    );
    return {
      calls,
      get: async (path: string) => {
        const res = await cached(
          new Request(`https://press.example.com${path}`),
          env as unknown as Env,
          ctx,
        );
        await Promise.all(waiting.splice(0));
        return res;
      },
    };
  }

  it("never serves one search from another search's copy", async () => {
    const { calls, get } = setup();
    expect(await (await get("/search?q=alpha")).text()).toBe("<p>?q=alpha</p>");
    expect(await (await get("/search?q=beta")).text()).toBe("<p>?q=beta</p>");
    await get("/search?q=alpha");
    expect(calls).toEqual(["?q=alpha", "?q=beta", "?q=alpha"]);
  });

  it("does not cache /search, with or without a query", async () => {
    for (const path of ["/search", "/search?q=x"]) {
      const { calls, get } = setup();
      const first = await get(path);
      await get(path);
      expect(first.headers.get("x-altpress-cache"), path).toBeNull();
      expect(calls, path).toHaveLength(2);
    }
  });

  it("still caches a post whose address only starts like search", async () => {
    const { calls, get } = setup();
    const path = `/searching-for-${crypto.randomUUID().slice(0, 8)}`;
    await get(path);
    await get(path);
    expect(calls).toHaveLength(1);
  });

  it("keeps the query out of every cache key", () => {
    const key = cacheKey(new URL("https://press.example.com/search?q=secret"), 1);
    expect(key).not.toContain("secret");
  });
});
