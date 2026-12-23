import { findOldLinkSlug } from "@altpress/core";
import { createDb } from "@altpress/db";

type Handler = (request: Request, env: Env, ctx: ExecutionContext) => Promise<Response> | Response;

/**
 * Sends a reader from an old address (a Substack `/p/my-post`) to the post that took its place.
 * It asks only after the site itself answered "not found", so a page of this site is never
 * replaced, and a normal page costs no extra query. The redirect is permanent, so search engines
 * move the old address to the new one. A GET or HEAD only. A failure of the lookup (a site that
 * is not set up yet) leaves the "not found" answer as it was.
 */
export function withOldLinks(next: Handler): Handler {
  return async (request, env, ctx) => {
    const response = await next(request, env, ctx);
    if (response.status !== 404 || (request.method !== "GET" && request.method !== "HEAD")) {
      return response;
    }
    const url = new URL(request.url);
    let slug: string | null = null;
    try {
      slug = await findOldLinkSlug(createDb(env.DB), decodePath(url.pathname));
    } catch {
      return response;
    }
    if (!slug) return response;
    return new Response(null, {
      status: 301,
      headers: {
        location: `/${encodeURIComponent(slug)}`,
        // Short, so a post that is taken down stops being reached by its old address soon.
        "cache-control": "public, max-age=300",
      },
    });
  };
}

/** The path as a person would write it (`/p/caf%C3%A9` is `/p/café`). A bad escape throws, and the caller treats that as no match. */
const decodePath = (pathname: string) => decodeURIComponent(pathname);
