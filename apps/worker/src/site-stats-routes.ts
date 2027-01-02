import {
  cleanCountry,
  cleanPath,
  deviceClass,
  referrerHost,
  SITE_PING_PATH,
  SITE_VIEW_PATH,
  utcDay,
  visitorHash,
} from "@altpress/analytics";
import {
  loadSiteStats,
  recordSitePing,
  recordSiteView,
  STATS_RANGES,
  type StatsRange,
} from "@altpress/core";
import { createDb } from "@altpress/db";
import { type Context, Hono } from "hono";
import { z } from "zod";
import { looksLikeMachineBrowser } from "./click-filter";
import { type OwnerEnvironment, statsGuard } from "./owner-guard";

/** The longest body the collector reads. A real message is under 400 characters. */
const MAX_BODY = 2000;
/** The name the page script makes for one visit: 8 random bytes in hex. */
const VISIT_ID = /^[0-9a-f]{16}$/;

/** What the collector answers to every message, good or not. The page script never reads it. */
function accepted(c: Context) {
  c.header("cache-control", "no-store");
  return c.body(null, 204);
}

async function readObject(request: Request): Promise<Record<string, unknown> | "too_big" | null> {
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY) return "too_big";
  const text = await request.text();
  if (text.length > MAX_BODY) return "too_big";
  try {
    const value: unknown = JSON.parse(text);
    return value !== null && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

/**
 * The doors of the site stats (D-171): the page view and the ping. They are open to
 * everyone, because a reader is not signed in, and they answer 204 to every message so that a
 * robot learns nothing. They set no cookie and keep no address: the address is used once, inside
 * a one-way hash that changes every day, and is then dropped. A stat that cannot be saved is
 * dropped too, because a reader must never see a broken page for the sake of a count.
 */
export function siteCollectRoutes() {
  const app = new Hono<{ Bindings: Env }>();

  app.post(SITE_VIEW_PATH, async (c) => {
    const body = await readObject(c.req.raw);
    if (body === "too_big") return c.text("Too big.", 413);
    const agent = c.req.header("user-agent") ?? "";
    const asn = c.req.raw.cf?.asn;
    const id = typeof body?.i === "string" && VISIT_ID.test(body.i) ? body.i : null;
    const path = cleanPath(body?.p);
    const key = c.env.FINGERPRINT_KEY;
    if (!id || !path || !key) return accepted(c);
    const host = new URL(c.req.url).hostname;
    // A test site on this computer runs inside a data centre on CI, so its network is not held
    // against it. Only a test site on localhost gets this: a real site never has ENV "test" (D-144).
    const onThisComputer = c.env.ENV === "test" && ["localhost", "127.0.0.1"].includes(host);
    const network = typeof asn === "number" && !onThisComputer ? asn : null;
    if (looksLikeMachineBrowser(agent, network)) return accepted(c);

    const now = new Date();
    try {
      const visitor = await visitorHash(
        key,
        utcDay(now),
        host,
        c.req.header("cf-connecting-ip") ?? "",
        agent,
      );
      await recordSiteView(createDb(c.env.DB), {
        id,
        at: now,
        path,
        referrer: referrerHost(body?.r, host),
        country: cleanCountry(c.req.raw.cf?.country),
        device: deviceClass(agent),
        visitor,
      });
    } catch {
      // The count is lost, the page is not. Nothing here is worth a log line: it would hold no reader data anyway.
    }
    return accepted(c);
  });

  app.post(SITE_PING_PATH, async (c) => {
    const body = await readObject(c.req.raw);
    if (body === "too_big") return c.text("Too big.", 413);
    const id = typeof body?.i === "string" && VISIT_ID.test(body.i) ? body.i : null;
    const seconds = body?.s;
    const depth = body?.d;
    if (
      !id ||
      typeof seconds !== "number" ||
      typeof depth !== "number" ||
      !Number.isFinite(seconds) ||
      !Number.isFinite(depth) ||
      seconds < 0 ||
      depth < 0
    ) {
      return accepted(c);
    }
    try {
      await recordSitePing(createDb(c.env.DB), { id, seconds, depth, now: new Date() });
    } catch {
      // As above: a lost ping costs a few seconds of reading time, nothing more.
    }
    return accepted(c);
  });

  return app;
}

function error(code: string, message: string, field: string | null = null) {
  return { error: { code, message, field } };
}

const rangeQuery = z
  .enum(Object.keys(STATS_RANGES) as [StatsRange, ...StatsRange[]])
  .default("30d");

/** `GET /api/v1/analytics/site?range=7d|30d|90d`: the numbers for the Analytics screen (D-171). */
export function siteStatsRoutes() {
  const app = new Hono<OwnerEnvironment>();
  app.use("*", statsGuard());
  app.use("*", async (c, next) => {
    await next();
    c.header("cache-control", "no-store");
  });

  app.get("/site", async (c) => {
    const range = rangeQuery.safeParse(c.req.query("range") ?? undefined);
    if (!range.success) {
      return c.json(error("invalid_input", "Use a range of 7d, 30d or 90d.", "range"), 400);
    }
    return c.json({ data: await loadSiteStats(createDb(c.env.DB), c.get("actor"), range.data) });
  });

  return app;
}
