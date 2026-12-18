import { env } from "cloudflare:workers";
import type { APIRoute } from "astro";
import { READER_HEADERS, robotsText, siteOrigin } from "../reader";

export const GET: APIRoute = () => {
  const origin = siteOrigin(env.SITE_URL);
  if (origin === "") return new Response("SITE_URL is not set.", { status: 404 });
  return new Response(robotsText(origin), {
    headers: { ...READER_HEADERS, "content-type": "text/plain; charset=utf-8" },
  });
};
