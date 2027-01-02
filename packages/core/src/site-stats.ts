import { and, type Db, eq, inArray, isNull, posts, sql } from "@altpress/db";
import { CoreError } from "./errors";
import type { Actor } from "./permissions";

// Site stats without cookies (docs/ANALYTICS.md, D-171). Each visit to a reader page is one row in
// `site_views`. The visitor is a one-way hash that changes every day, so the numbers count "a
// visitor on a day" and nobody can be followed from one day to the next. There is no address here.

/** A visitor who sends more than this many views in one day is not counted further. It stops a flood. */
export const SITE_VIEWS_PER_VISITOR_PER_DAY = 300;
/** Raw visits are kept this long. */
export const SITE_VIEW_KEEP_DAYS = 90;
/** The most seconds one visit can hold (2 hours). A longer read is most likely a tab left open. */
const MAX_SECONDS = 7200;
/** A visit can be changed by a later message for one day only. */
const PING_WINDOW_MS = 24 * 60 * 60 * 1000;
/** A reader who got this far down the page has read to the end. */
const FINISHED_DEPTH = 90;
const TOP_LIST = 10;
const DAY_MS = 24 * 60 * 60 * 1000;

export const STATS_RANGES = { "7d": 7, "30d": 30, "90d": 90 } as const;
export type StatsRange = keyof typeof STATS_RANGES;

export interface SiteViewInput {
  id: string;
  at: Date;
  path: string;
  referrer: string | null;
  country: string | null;
  device: "mobile" | "tablet" | "desktop";
  visitor: string;
}

const dayOf = (at: Date) => at.toISOString().slice(0, 10);

/**
 * Stores one visit. Returns false when nothing was stored: the same visit was sent twice, or the
 * visitor has sent more than the limit today. The limit is checked in the same statement, so two
 * requests at once cannot both pass it.
 */
export async function recordSiteView(db: Db, view: SiteViewInput): Promise<boolean> {
  const day = dayOf(view.at);
  const result = await db.run(sql`
    insert or ignore into site_views (id, "at", day, path, referrer, country, device, visitor)
    select ${view.id}, ${view.at.getTime()}, ${day}, ${view.path}, ${view.referrer}, ${view.country}, ${view.device}, ${view.visitor}
    where (select count(*) from site_views where visitor = ${view.visitor} and day = ${day}) < ${SITE_VIEWS_PER_VISITOR_PER_DAY}
  `);
  return (result.meta.changes ?? 0) > 0;
}

/**
 * A later message about a visit: how many seconds the reader was active and how far down they got.
 * Both only grow, and both have an upper limit. A visit that is unknown, or older than a day,
 * is left alone.
 */
export async function recordSitePing(
  db: Db,
  ping: { id: string; seconds: number; depth: number; now: Date },
): Promise<void> {
  const seconds = Math.min(Math.max(Math.trunc(ping.seconds), 0), MAX_SECONDS);
  const depth = Math.min(Math.max(Math.trunc(ping.depth), 0), 100);
  await db.run(sql`
    update site_views
    set seconds = max(seconds, ${seconds}), depth = max(depth, ${depth})
    where id = ${ping.id} and "at" > ${ping.now.getTime() - PING_WINDOW_MS}
  `);
}

/** Removes visits older than 90 days. Safe to run twice. Returns how many it removed. */
export async function purgeSiteViews(db: Db, now: Date): Promise<number> {
  const cutoff = dayOf(new Date(now.getTime() - SITE_VIEW_KEEP_DAYS * DAY_MS));
  const result = await db.run(sql`delete from site_views where day < ${cutoff}`);
  return result.meta.changes ?? 0;
}

export interface SiteStats {
  range: StatsRange;
  /** The first and last day of the range, in UTC. */
  from: string;
  to: string;
  totals: {
    /** The visitors of each day added up. A person who comes on two days counts twice. */
    visitors: number;
    views: number;
    minutes: number;
    /** Views where the reader got to the end of the page. */
    finished: number;
    /** Seconds of active reading for a view where the reader was active at all. */
    averageSeconds: number;
  };
  days: { day: string; visitors: number; views: number; minutes: number }[];
  pages: {
    path: string;
    /** The title of the post or page, "Home" for the front page, or null for any other address. */
    title: string | null;
    views: number;
    visitors: number;
    minutes: number;
    /** The share of views (0 to 100) where the reader got to the end. */
    finishedShare: number;
  }[];
  /** Where visitors came from. `host` is null for a visit with no referrer (direct). */
  sources: { host: string | null; views: number }[];
  countries: { country: string; views: number }[];
  devices: { mobile: number; tablet: number; desktop: number };
}

/** Only the owner and editors see the numbers. An agent key gets no access yet (phase 2). */
function assertMaySeeSiteStats(actor: Actor): void {
  if (actor.type === "user" && (actor.role === "owner" || actor.role === "editor")) return;
  throw new CoreError("not_allowed", "You do not have permission to do this.");
}

/** A list of the days from `from` to `to`, both in "YYYY-MM-DD" form. */
function daysBetween(from: string, to: string): string[] {
  const days: string[] = [];
  for (
    let time = Date.parse(`${from}T00:00:00Z`);
    time <= Date.parse(`${to}T00:00:00Z`);
    time += DAY_MS
  ) {
    days.push(dayOf(new Date(time)));
  }
  return days;
}

const toMinutes = (seconds: number) => Math.round(seconds / 60);

export async function loadSiteStats(
  db: Db,
  actor: Actor,
  range: StatsRange,
  now: Date = new Date(),
): Promise<SiteStats> {
  assertMaySeeSiteStats(actor);
  const length = STATS_RANGES[range];
  const to = dayOf(now);
  const from = dayOf(new Date(now.getTime() - (length - 1) * DAY_MS));

  const perDay = await db.all<{
    day: string;
    visitors: number;
    views: number;
    seconds: number;
  }>(sql`
    select day, count(distinct visitor) as visitors, count(*) as views, coalesce(sum(seconds), 0) as seconds
    from site_views where day >= ${from} and day <= ${to} group by day
  `);
  const [sums] = await db.all<{ finished: number; active: number; activeSeconds: number }>(sql`
    select coalesce(sum(case when depth >= ${FINISHED_DEPTH} then 1 else 0 end), 0) as finished,
           coalesce(sum(case when seconds > 0 then 1 else 0 end), 0) as active,
           coalesce(sum(seconds), 0) as activeSeconds
    from site_views where day >= ${from} and day <= ${to}
  `);
  const pages = await db.all<{
    path: string;
    views: number;
    visitors: number;
    seconds: number;
    finished: number;
  }>(sql`
    select path, count(*) as views, count(distinct visitor || day) as visitors,
           coalesce(sum(seconds), 0) as seconds,
           coalesce(sum(case when depth >= ${FINISHED_DEPTH} then 1 else 0 end), 0) as finished
    from site_views where day >= ${from} and day <= ${to}
    group by path order by views desc, path asc limit ${TOP_LIST}
  `);
  const sources = await db.all<{ host: string | null; views: number }>(sql`
    select referrer as host, count(*) as views from site_views
    where day >= ${from} and day <= ${to}
    group by referrer order by views desc, referrer asc limit ${TOP_LIST}
  `);
  const countries = await db.all<{ country: string; views: number }>(sql`
    select country, count(*) as views from site_views
    where day >= ${from} and day <= ${to} and country is not null
    group by country order by views desc, country asc limit ${TOP_LIST}
  `);
  const devices = await db.all<{ device: "mobile" | "tablet" | "desktop"; views: number }>(sql`
    select device, count(*) as views from site_views
    where day >= ${from} and day <= ${to} group by device
  `);

  // The title of each post or page in the list. A path like "/welcome" is the post with that slug.
  const slugs = pages.filter((row) => /^\/[^/]+$/.test(row.path)).map((row) => row.path.slice(1));
  const titles = new Map<string, string>();
  if (slugs.length > 0) {
    const found = await db
      .select({ slug: posts.slug, title: posts.title })
      .from(posts)
      .where(
        and(inArray(posts.slug, slugs), eq(posts.status, "published"), isNull(posts.deletedAt)),
      );
    for (const row of found) titles.set(`/${row.slug}`, row.title);
  }

  const byDay = new Map(perDay.map((row) => [row.day, row]));
  const days = daysBetween(from, to).map((day) => {
    const row = byDay.get(day);
    return {
      day,
      visitors: row?.visitors ?? 0,
      views: row?.views ?? 0,
      minutes: toMinutes(row?.seconds ?? 0),
    };
  });

  const active = sums?.active ?? 0;
  return {
    range,
    from,
    to,
    totals: {
      visitors: perDay.reduce((total, row) => total + row.visitors, 0),
      views: perDay.reduce((total, row) => total + row.views, 0),
      minutes: toMinutes(sums?.activeSeconds ?? 0),
      finished: sums?.finished ?? 0,
      averageSeconds: active === 0 ? 0 : Math.round((sums?.activeSeconds ?? 0) / active),
    },
    days,
    pages: pages.map((row) => ({
      path: row.path,
      title: row.path === "/" ? "Home" : (titles.get(row.path) ?? null),
      views: row.views,
      visitors: row.visitors,
      minutes: toMinutes(row.seconds),
      finishedShare: Math.round((row.finished / row.views) * 100),
    })),
    sources,
    countries,
    devices: {
      mobile: devices.find((row) => row.device === "mobile")?.views ?? 0,
      tablet: devices.find((row) => row.device === "tablet")?.views ?? 0,
      desktop: devices.find((row) => row.device === "desktop")?.views ?? 0,
    },
  };
}
