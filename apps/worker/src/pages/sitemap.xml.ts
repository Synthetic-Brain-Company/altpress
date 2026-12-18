import { env } from "cloudflare:workers";
import { listPublishedPosts } from "@altpress/core";
import { createDb } from "@altpress/db";
import type { APIRoute } from "astro";
import { READER_HEADERS, sitemapXml, siteOrigin } from "../reader";

// A sitemap may hold 50,000 addresses. Five pages of 100 is plenty for now.
const PAGES = 5;

export const GET: APIRoute = async () => {
  const origin = siteOrigin(env.SITE_URL);
  if (origin === "") return new Response("SITE_URL is not set.", { status: 404 });
  const db = createDb(env.DB);
  const items: Awaited<ReturnType<typeof listPublishedPosts>>["items"] = [];
  try {
    let cursor: string | undefined;
    for (let page = 0; page < PAGES; page += 1) {
      const result = await listPublishedPosts(db, { limit: 100, cursor });
      items.push(...result.items);
      if (!result.nextCursor) break;
      cursor = result.nextCursor;
    }
  } catch {
    // A site that is not set up yet has no posts table. The list is empty.
  }
  return new Response(sitemapXml(origin, items), {
    headers: { ...READER_HEADERS, "content-type": "application/xml; charset=utf-8" },
  });
};
