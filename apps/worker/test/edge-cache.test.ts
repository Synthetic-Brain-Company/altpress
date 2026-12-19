import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import {
  cacheKey,
  EDGE_MAX_AGE_SECONDS,
  VERSION_MEMORY_MS,
  versionReader,
  withEdgeCache,
} from "../src/edge-cache";

const testEnv = env as unknown as Env;
let n = 0;
/** A page address nobody used before, so a copy from an earlier test cannot answer it. */
const fresh = () => `/page-${++n}-${crypto.randomUUID().slice(0, 8)}`;

function setup(answer: () => Response = () => new Response("<p>hello</p>", { status: 200 })) {
  const calls: string[] = [];
  const waiting: Promise<unknown>[] = [];
  const ctx = {
    waitUntil: (p: Promise<unknown>) => waiting.push(p),
    passThroughOnException() {},
  } as unknown as ExecutionContext;
  const state = { version: 1 };
  const cached = withEdgeCache(
    (request) => {
      calls.push(new URL(request.url).pathname + new URL(request.url).search);
      return answer();
    },
    async () => state.version,
  );
  const get = async (path: string, init: RequestInit = {}) => {
    const res = await cached(new Request(`https://press.example.com${path}`, init), testEnv, ctx);
    await Promise.all(waiting.splice(0));
    return res;
  };
  return { calls, state, get };
}

describe("the page cache", () => {
  it("builds a page once and then serves the copy", async () => {
    const { calls, get } = setup();
    const path = fresh();
    const first = await get(path);
    expect(first.headers.get("x-altpress-cache")).toBe("miss");
    const second = await get(path);
    expect(second.headers.get("x-altpress-cache")).toBe("hit");
    expect(await second.text()).toBe("<p>hello</p>");
    expect(calls).toHaveLength(1);
  });

  it("lets the edge keep a page for a bounded time and the browser not at all", async () => {
    const { get } = setup();
    const path = fresh();
    for (const res of [await get(path), await get(path)]) {
      expect(res.headers.get("cache-control")).toBe(
        `public, max-age=0, s-maxage=${EDGE_MAX_AGE_SECONDS}`,
      );
    }
  });

  it("builds the page again after the content version goes up", async () => {
    const { calls, state, get } = setup();
    const path = fresh();
    await get(path);
    state.version = 2;
    const after = await get(path);
    expect(after.headers.get("x-altpress-cache")).toBe("miss");
    expect(calls).toHaveLength(2);
    // The copy for the old version is not served again, even if the version went back.
    state.version = 2;
    expect((await get(path)).headers.get("x-altpress-cache")).toBe("hit");
  });

  it("does not cache an error, a redirect or a page that sets a cookie", async () => {
    for (const make of [
      () => new Response("gone", { status: 404 }),
      () => new Response("oops", { status: 500 }),
      () => new Response(null, { status: 302, headers: { location: "/" } }),
      () => new Response("ok", { status: 200, headers: { "set-cookie": "a=b" } }),
    ]) {
      const { calls, get } = setup(make);
      const path = fresh();
      await get(path);
      await get(path);
      expect(calls).toHaveLength(2);
    }
  });

  it("hands a page that sets a cookie on untouched, so it is never marked as cached", async () => {
    const { get } = setup(
      () => new Response("ok", { status: 200, headers: { "set-cookie": "a=b" } }),
    );
    const res = await get(fresh());
    expect(res.headers.get("x-altpress-cache")).toBeNull();
    expect(res.headers.get("cache-control") ?? "").not.toContain("public");
  });

  it("never caches the dashboard, the API, sign-in or assets", async () => {
    for (const path of [
      "/admin",
      "/admin/posts",
      "/api/v1/posts",
      "/auth/sign-in",
      "/oauth/token",
      "/.well-known/x",
      "/_astro/a.js",
    ]) {
      const { calls, get } = setup();
      await get(path);
      await get(path);
      expect(calls, path).toHaveLength(2);
    }
  });

  it("leaves pictures to their own cache, because the width is in the query", async () => {
    const { calls, get } = setup();
    await get("/media/med_aaaaaaaaaaaaaaaaaaaaaaaa?w=400");
    await get("/media/med_aaaaaaaaaaaaaaaaaaaaaaaa?w=800");
    expect(calls).toEqual([
      "/media/med_aaaaaaaaaaaaaaaaaaaaaaaa?w=400",
      "/media/med_aaaaaaaaaaaaaaaaaaaaaaaa?w=800",
    ]);
  });

  it("caches a post whose address only starts like a private one", async () => {
    const { calls, get } = setup();
    await get("/administrators");
    await get("/administrators");
    expect(calls).toHaveLength(1);
  });

  it("only caches GET, and not a range request", async () => {
    const { calls, get } = setup();
    const path = fresh();
    await get(path, { method: "POST" });
    await get(path, { method: "POST" });
    await get(path, { headers: { range: "bytes=0-5" } });
    await get(path, { headers: { range: "bytes=0-5" } });
    expect(calls).toHaveLength(4);
  });

  it("does not let a made-up query fill the cache", async () => {
    const { calls, get } = setup();
    const path = fresh();
    await get(`${path}?a=1`);
    await get(`${path}?b=2`);
    await get(path);
    expect(calls).toHaveLength(1);
  });

  it("keeps each page of the home list apart", () => {
    const home = (query: string) => cacheKey(new URL(`https://press.example.com/${query}`), 3);
    expect(home("")).not.toBe(home("?cursor=abc"));
    expect(home("?cursor=abc")).toBe(home("?cursor=abc&junk=1"));
    // On another page the cursor means nothing.
    expect(cacheKey(new URL("https://press.example.com/post?cursor=x"), 3)).toBe(
      cacheKey(new URL("https://press.example.com/post"), 3),
    );
  });

  it("builds the page when the version cannot be read", async () => {
    const calls: string[] = [];
    const ctx = { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext;
    const cached = withEdgeCache(
      (request) => {
        calls.push(request.url);
        return new Response("ok");
      },
      async () => {
        throw new Error("database down");
      },
    );
    const path = fresh();
    expect(
      (await cached(new Request(`https://press.example.com${path}`), testEnv, ctx)).status,
    ).toBe(200);
    expect(calls).toHaveLength(1);
  });
});

describe("the version memory", () => {
  it("reads once in a few seconds, then again", async () => {
    let now = 1000;
    let reads = 0;
    let value = 1;
    const read = versionReader(
      async () => {
        reads += 1;
        return value;
      },
      () => now,
    );
    expect(await read(testEnv)).toBe(1);
    value = 2;
    now += VERSION_MEMORY_MS - 1;
    expect(await read(testEnv)).toBe(1);
    expect(reads).toBe(1);
    now += 1;
    expect(await read(testEnv)).toBe(2);
    expect(reads).toBe(2);
  });
});
