import { env } from "cloudflare:test";
import { afterEach, describe, expect, it, vi } from "vitest";
import { limitSearch } from "../src/search-limit";

const KEY = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
const ADDRESS = "203.0.113.77";

/** A stand-in for the rate limiter. It records each key and allows or refuses. */
function fakeLimiter(allow = true) {
  const keys: string[] = [];
  const limiter = {
    async limit({ key }: { key: string }) {
      keys.push(key);
      return { success: allow };
    },
  };
  return { limiter: limiter as unknown as RateLimit, keys };
}

const testEnv = (limiter: RateLimit | undefined, key = KEY) =>
  ({ ...env, FINGERPRINT_KEY: key, SEARCH_LIMITER: limiter }) as unknown as Env;

const search = (query = "q=hello", address: string | null = ADDRESS, path = "/search") =>
  new Request(`http://localhost:8787${path}?${query}`, {
    headers: address ? { "cf-connecting-ip": address } : {},
  });

afterEach(() => vi.restoreAllMocks());

describe("which searches are counted", () => {
  it("counts a search with words in it", async () => {
    const { limiter, keys } = fakeLimiter();
    expect(await limitSearch(search(), testEnv(limiter))).toBeNull();
    expect(keys).toHaveLength(1);
  });

  it("does not count the search page with nothing typed", async () => {
    const { limiter, keys } = fakeLimiter(false);
    for (const query of ["", "q=", "q=%20%20", "other=1"]) {
      expect(await limitSearch(search(query), testEnv(limiter)), query).toBeNull();
    }
    expect(keys).toHaveLength(0);
  });

  it("does not count other pages", async () => {
    const { limiter, keys } = fakeLimiter(false);
    for (const path of ["/", "/searching", "/tag/search", "/api/v1/search"]) {
      expect(
        await limitSearch(search("q=hello", ADDRESS, path), testEnv(limiter)),
        path,
      ).toBeNull();
    }
    expect(keys).toHaveLength(0);
  });

  it("counts nobody when there is no address (local development)", async () => {
    const { limiter, keys } = fakeLimiter(false);
    expect(await limitSearch(search("q=hello", null), testEnv(limiter))).toBeNull();
    expect(keys).toHaveLength(0);
  });
});

describe("a reader over the limit", () => {
  it("gets a 429 page that says to wait", async () => {
    const { limiter } = fakeLimiter(false);
    const res = await limitSearch(search(), testEnv(limiter));
    expect(res?.status).toBe(429);
    expect(res?.headers.get("retry-after")).toBe("60");
    expect(res?.headers.get("cache-control")).toBe("no-store");
    expect(res?.headers.get("content-type")).toContain("text/html");
    expect(await res?.text()).toContain("Please wait a minute");
  });

  it("does not repeat the address or the search in the page", async () => {
    const { limiter } = fakeLimiter(false);
    const res = await limitSearch(search("q=secret+words"), testEnv(limiter));
    const text = (await res?.text()) ?? "";
    expect(text).not.toContain(ADDRESS);
    expect(text).not.toContain("secret");
  });
});

describe("the key the limiter gets", () => {
  it("is never the address, and does not contain it", async () => {
    const { limiter, keys } = fakeLimiter();
    await limitSearch(search(), testEnv(limiter));
    expect(keys[0]).toBeTruthy();
    expect(keys[0]).not.toContain(ADDRESS);
    expect(keys[0]).not.toContain("203");
  });

  it("is the same for the same reader on the same day", async () => {
    const { limiter, keys } = fakeLimiter();
    const noon = new Date("2026-12-19T12:00:00Z");
    const evening = new Date("2026-12-19T23:59:00Z");
    await limitSearch(search(), testEnv(limiter), noon);
    await limitSearch(search("q=other"), testEnv(limiter), evening);
    expect(keys[0]).toBe(keys[1]);
  });

  it("is different for another reader", async () => {
    const { limiter, keys } = fakeLimiter();
    await limitSearch(search("q=a", "203.0.113.1"), testEnv(limiter));
    await limitSearch(search("q=a", "203.0.113.2"), testEnv(limiter));
    expect(keys[0]).not.toBe(keys[1]);
  });

  it("is different on the next day", async () => {
    const { limiter, keys } = fakeLimiter();
    await limitSearch(search(), testEnv(limiter), new Date("2026-12-19T12:00:00Z"));
    await limitSearch(search(), testEnv(limiter), new Date("2026-12-20T12:00:00Z"));
    expect(keys[0]).not.toBe(keys[1]);
  });

  it("is different with another fingerprint key, so it cannot be guessed from the address", async () => {
    const otherKey = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
    const { limiter, keys } = fakeLimiter();
    await limitSearch(search(), testEnv(limiter, KEY));
    await limitSearch(search(), testEnv(limiter, otherKey));
    expect(keys[0]).not.toBe(keys[1]);
  });
});

describe("when the limiter does not work", () => {
  it("lets the search through if the limiter throws, and logs no address", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const limiter = {
      async limit() {
        throw new Error(`failed for ${ADDRESS}`);
      },
    } as unknown as RateLimit;
    expect(await limitSearch(search(), testEnv(limiter))).toBeNull();
    expect(logged).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(logged.mock.calls)).not.toContain(ADDRESS);
  });

  it("lets the search through if the site has no limiter", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await limitSearch(search(), testEnv(undefined))).toBeNull();
  });

  it("lets the search through if the fingerprint key is not usable", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { limiter, keys } = fakeLimiter(false);
    expect(await limitSearch(search(), testEnv(limiter, "not-a-key"))).toBeNull();
    expect(keys).toHaveLength(0);
  });
});

describe("what is written to the logs", () => {
  it("never holds the address, in a normal run or over the limit", async () => {
    const spies = [
      vi.spyOn(console, "log").mockImplementation(() => {}),
      vi.spyOn(console, "error").mockImplementation(() => {}),
      vi.spyOn(console, "warn").mockImplementation(() => {}),
    ];
    await limitSearch(search(), testEnv(fakeLimiter(true).limiter));
    await limitSearch(search(), testEnv(fakeLimiter(false).limiter));
    for (const spy of spies) expect(JSON.stringify(spy.mock.calls)).not.toContain(ADDRESS);
  });
});
