import { env } from "cloudflare:workers";
import { listPublicTerms, listPublishedPosts, readSiteDesignForServer } from "@altpress/core";
import { createDb } from "@altpress/db";
import type { APIRoute } from "astro";
import { llmsText, READER_HEADERS, siteOrigin } from "../reader";
import { siteInfo } from "../site";

export const GET: APIRoute = async () => {
  const db = createDb(env.DB);
  const site = await siteInfo(env);
  const design = await readSiteDesignForServer(db);
  let items: Awaited<ReturnType<typeof listPublishedPosts>>["items"] = [];
  let terms: Awaited<ReturnType<typeof listPublicTerms>> = { tags: [], categories: [] };
  try {
    items = (await listPublishedPosts(db, { limit: 100, excludeSamples: true })).items;
    terms = await listPublicTerms(db);
  } catch {
    // A site that is not set up yet has no posts table. The list is empty.
  }
  return new Response(llmsText(site, design, items, siteOrigin(env.SITE_URL), terms), {
    headers: { ...READER_HEADERS, "content-type": "text/plain; charset=utf-8" },
  });
};
