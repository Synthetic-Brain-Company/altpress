import { env } from "cloudflare:workers";
import { listPublishedWithContent, readSiteDesignForServer } from "@altpress/core";
import { createDb } from "@altpress/db";
import type { APIRoute } from "astro";
import { READER_HEADERS, rssXml, siteOrigin } from "../reader";
import { siteInfo } from "../site";

export const GET: APIRoute = async () => {
  const origin = siteOrigin(env.SITE_URL);
  if (origin === "") return new Response("SITE_URL is not set.", { status: 404 });
  const db = createDb(env.DB);
  const site = await siteInfo(env);
  const design = await readSiteDesignForServer(db);
  let items: Awaited<ReturnType<typeof listPublishedWithContent>> = [];
  try {
    items = await listPublishedWithContent(db, 20);
  } catch {
    // A site that is not set up yet has no posts table. The feed is empty.
  }
  return new Response(rssXml(site, design, items, origin), {
    headers: { ...READER_HEADERS, "content-type": "application/rss+xml; charset=utf-8" },
  });
};
