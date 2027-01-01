import { env } from "cloudflare:workers";
import { listPublicTerms, listPublishedPageAddresses, listPublishedPosts } from "@altpress/core";
import { createDb } from "@altpress/db";
import type { APIRoute } from "astro";
import { READER_HEADERS, sitemapXml, siteOrigin } from "../reader";

// A sitemap may hold 50,000 addresses. Five pages of 100 is plenty for now.
const PAGES = 5;

export const GET: APIRoute = async () => {
  const origin = siteOrigin(env.SITE_URL);
  if (origin === "") return new Response("SITE_URL is not set.", { status: 404 });
  const db = createDb(env.DB);
  const items: { slug: string; publishedAt: Date }[] = [];
  let terms: Awaited<ReturnType<typeof listPublicTerms>> = { tags: [], categories: [] };
  try {
    let cursor: string | undefined;
    for (let page = 0; page < PAGES; page += 1) {
      const result = await listPublishedPosts(db, { limit: 100, cursor, excludeSamples: true });
      items.push(...result.items);
      if (!result.nextCursor) break;
      cursor = result.nextCursor;
    }
    // Pages are not in the post list, so they are added here.
    items.push(...(await listPublishedPageAddresses(db)));
    terms = await listPublicTerms(db);
  } catch {
    // A site that is not set up yet has no posts table. The list is empty.
  }
  return new Response(sitemapXml(origin, items, terms), {
    headers: { ...READER_HEADERS, "content-type": "application/xml; charset=utf-8" },
  });
};
