import { readContentVersion } from "@altpress/core";
import { createDb } from "@altpress/db";

type Fetcher = (request: Request, env: Env, ctx: ExecutionContext) => Response | Promise<Response>;

/** How long a cached page may live at the edge. A change shows sooner than this (see below). */
export const EDGE_MAX_AGE_SECONDS = 300;
/** A Worker remembers the content version this long, so a busy site reads it once in a while. */
export const VERSION_MEMORY_MS = 5000;

/**
 * Pages that are not for readers, that a person must always see fresh, or that depend on a query
 * (`/search`, and `/media` for its `?w=` width). A picture never changes and keeps its own cache.
 */
const NOT_CACHED = [
  "/admin",
  "/_astro",
  "/api",
  "/auth",
  "/oauth",
  "/.well-known",
  "/search",
  "/media",
];

/** Remembers the content version for a few seconds in this Worker. */
export function versionReader(read: (env: Env) => Promise<number>, clock: () => number = Date.now) {
  let value = 0;
  let readAt = Number.NEGATIVE_INFINITY;
  return async (env: Env): Promise<number> => {
    const now = clock();
    if (now - readAt < VERSION_MEMORY_MS) return value;
    value = await read(env);
    readAt = now;
    return value;
  };
}

const readVersion = versionReader((env) => readContentVersion(createDb(env.DB)));

/**
 * The address a page is cached under: the page address plus the content version. The only query
 * the site understands is `cursor` on the home page, so nothing else goes in. A reader who adds
 * `?junk=1` to an address cannot fill the cache with copies.
 */
export function cacheKey(url: URL, version: number): string {
  const cursor = url.pathname === "/" ? url.searchParams.get("cursor") : null;
  const key = new URL(url.origin + url.pathname);
  if (cursor) key.searchParams.set("cursor", cursor);
  key.searchParams.set("v", String(version));
  return key.toString();
}

function cacheable(request: Request, url: URL): boolean {
  if (request.method !== "GET") return false;
  if (request.headers.has("range")) return false;
  return !NOT_CACHED.some((root) => url.pathname === root || url.pathname.startsWith(`${root}/`));
}

/**
 * Serves reader pages from the edge cache (docs/ARCHITECTURE.md > How reader pages stay fast and
 * fresh). A page is stored under its address plus the content version. When a post goes live, is
 * taken down, edited or deleted, or the site's name or design changes, the version goes up, so the
 * old copies are never asked for again. A change shows within about 5 seconds (the time a Worker
 * remembers the version). If the version cannot go up (a database failure), a copy lives at most
 * 5 minutes.
 *
 * Only a plain 200 answer is stored: never an error, a redirect, or a page that sets a cookie.
 * If the cache or the version fails, the page is built as if there were no cache.
 */
export function withEdgeCache(next: Fetcher, version = readVersion): Fetcher {
  return async (request, env, ctx) => {
    const url = new URL(request.url);
    if (!cacheable(request, url)) return next(request, env, ctx);

    let key: Request;
    let cache: Cache;
    try {
      cache = (caches as unknown as { default: Cache }).default;
      key = new Request(cacheKey(url, await version(env)));
      const hit = await cache.match(key);
      if (hit) {
        const copy = new Response(hit.body, hit);
        copy.headers.set("x-altpress-cache", "hit");
        return copy;
      }
    } catch {
      console.error("The page cache could not be read. The page is built without it.");
      return next(request, env, ctx);
    }

    const response = await next(request, env, ctx);
    if (response.status !== 200 || response.headers.has("set-cookie")) return response;

    const stored = new Response(response.clone().body, response);
    stored.headers.set("cache-control", `public, max-age=0, s-maxage=${EDGE_MAX_AGE_SECONDS}`);
    ctx.waitUntil(
      cache.put(key, stored).catch(() => {
        console.error("The page cache could not be written.");
      }),
    );
    const out = new Response(response.body, response);
    out.headers.set("cache-control", `public, max-age=0, s-maxage=${EDGE_MAX_AGE_SECONDS}`);
    out.headers.set("x-altpress-cache", "miss");
    return out;
  };
}
