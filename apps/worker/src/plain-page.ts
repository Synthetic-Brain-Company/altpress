import {
  DEFAULT_SITE_DESIGN,
  readSiteDesignForServer,
  readSiteMenuForServer,
} from "@altpress/core";
import { createDb } from "@altpress/db";
import { escapeHtml } from "@altpress/theme-kit";
import type { MiddlewareHandler } from "hono";
import { siteInfo } from "./site";
import { siteView, themeCss, themeFor } from "./theme";

/**
 * The sign-up steps and the email choices are small pages made in `subscribe-routes.ts` with
 * `page()`. `page()` answers with the words of the page and this header. The middleware below then
 * puts the words into the theme (its CSS, header and footer), so these pages look like the rest of
 * the site (D-149). Nothing about how the pages work changes.
 */
export const PLAIN_TITLE_HEADER = "x-altpress-plain-title";

export const plainPageTheme: MiddlewareHandler<{ Bindings: Env }> = async (c, next) => {
  await next();
  const encoded = c.res.headers.get(PLAIN_TITLE_HEADER);
  if (encoded === null) return;
  const title = decodeURIComponent(encoded);
  const bodyHtml = await c.res.text();
  const site = await siteInfo(c.env);
  const design = await readSiteDesignForServer(createDb(c.env.DB)).catch(() => DEFAULT_SITE_DESIGN);
  const menu = await readSiteMenuForServer(createDb(c.env.DB)).catch(() => []);
  const headers = new Headers(c.res.headers);
  headers.delete(PLAIN_TITLE_HEADER);
  headers.delete("content-length");
  c.res = new Response(
    `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${escapeHtml(title)}</title><style>${themeCss(design)}</style></head>
<body>${themeFor(design).message(siteView(site, design, "other", menu), title, bodyHtml)}</body>
</html>`,
    { status: c.res.status, headers },
  );
  // Hono copies the headers of the old answer onto a new one. Take these two off again.
  c.res.headers.delete(PLAIN_TITLE_HEADER);
  c.res.headers.delete("content-length");
};
