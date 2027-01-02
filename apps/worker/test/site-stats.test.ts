import { env } from "cloudflare:test";
import {
  type Actor,
  CoreError,
  loadSiteStats,
  purgeSiteViews,
  recordSitePing,
  recordSiteView,
  SITE_VIEWS_PER_VISITOR_PER_DAY,
} from "@altpress/core";
import { createDb, posts, siteViews } from "@altpress/db";
import { beforeEach, describe, expect, it } from "vitest";
import { resetDatabase } from "./migrate";

const db = () => createDb(env.DB);
const owner: Actor = { type: "user", id: "usr_owner", role: "owner" };
const NOW = new Date("2027-01-10T12:00:00Z");

let counter = 0;
function view(overrides: Partial<Parameters<typeof recordSiteView>[1]> = {}) {
  counter += 1;
  return {
    id: `view${String(counter).padStart(12, "0")}`,
    at: NOW,
    path: "/",
    referrer: null,
    country: "IN",
    device: "desktop" as const,
    visitor: "visitor-a",
    ...overrides,
  };
}

beforeEach(async () => {
  await resetDatabase();
  counter = 0;
});

describe("recordSiteView", () => {
  it("stores one row with the day, and nothing that names a person", async () => {
    expect(await recordSiteView(db(), view({ path: "/hello", referrer: "example.com" }))).toBe(
      true,
    );
    const rows = await db().select().from(siteViews);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      day: "2027-01-10",
      path: "/hello",
      referrer: "example.com",
      country: "IN",
      device: "desktop",
      seconds: 0,
      depth: 0,
    });
    expect(Object.keys(rows[0] ?? {}).sort()).toEqual([
      "at",
      "country",
      "day",
      "depth",
      "device",
      "id",
      "path",
      "referrer",
      "seconds",
      "visitor",
    ]);
  });

  it("counts a repeated message for the same visit once", async () => {
    const one = view();
    expect(await recordSiteView(db(), one)).toBe(true);
    expect(await recordSiteView(db(), one)).toBe(false);
    expect(await db().select().from(siteViews)).toHaveLength(1);
  });

  it("stops counting a visitor who sends more than the limit in one day", async () => {
    const rows = Array.from({ length: SITE_VIEWS_PER_VISITOR_PER_DAY }, () => view());
    // D1 allows 100 bound values in a query, and a row has 10.
    for (let index = 0; index < rows.length; index += 9) {
      await db()
        .insert(siteViews)
        .values(rows.slice(index, index + 9).map((row) => ({ ...row, day: "2027-01-10" })));
    }
    expect(await recordSiteView(db(), view())).toBe(false);
    // Another visitor, or the same one tomorrow, is not affected.
    expect(await recordSiteView(db(), view({ visitor: "visitor-b" }))).toBe(true);
    expect(await recordSiteView(db(), view({ at: new Date("2027-01-11T01:00:00Z") }))).toBe(true);
  });
});

describe("recordSitePing", () => {
  it("raises the seconds and the depth, and never lowers them", async () => {
    const one = view();
    await recordSiteView(db(), one);
    await recordSitePing(db(), { id: one.id, seconds: 20, depth: 60, now: NOW });
    await recordSitePing(db(), { id: one.id, seconds: 10, depth: 30, now: NOW });
    const [row] = await db().select().from(siteViews);
    expect(row).toMatchObject({ seconds: 20, depth: 60 });
  });

  it("keeps the numbers inside sensible limits", async () => {
    const one = view();
    await recordSiteView(db(), one);
    await recordSitePing(db(), { id: one.id, seconds: 999_999, depth: 500, now: NOW });
    const [row] = await db().select().from(siteViews);
    expect(row?.seconds).toBe(7200);
    expect(row?.depth).toBe(100);
  });

  it("ignores a visit that is unknown or more than a day old", async () => {
    await recordSitePing(db(), { id: "nothing000000000", seconds: 5, depth: 5, now: NOW });
    const old = view({ at: new Date("2027-01-08T12:00:00Z") });
    await recordSiteView(db(), old);
    await recordSitePing(db(), { id: old.id, seconds: 5, depth: 5, now: NOW });
    const [row] = await db().select().from(siteViews);
    expect(row).toMatchObject({ seconds: 0, depth: 0 });
  });
});

describe("loadSiteStats", () => {
  async function seed() {
    await db().insert(posts).values({
      id: "pst_welcome00000000000000",
      kind: "post",
      title: "Welcome to the press",
      slug: "welcome",
      content: "{}",
      status: "published",
      createdByType: "user",
      createdById: "usr_owner",
    });
    const rows = [
      view({ path: "/welcome", referrer: "news.ycombinator.com", visitor: "a" }),
      view({ path: "/welcome", referrer: "news.ycombinator.com", visitor: "b", country: "US" }),
      view({ path: "/welcome", visitor: "a" }),
      view({ path: "/", visitor: "c", device: "mobile" }),
      view({
        path: "/welcome",
        visitor: "a",
        at: new Date("2027-01-09T09:00:00Z"),
        device: "tablet",
      }),
    ];
    for (const row of rows) await recordSiteView(db(), row);
    await recordSitePing(db(), { id: rows[0]?.id ?? "", seconds: 120, depth: 95, now: NOW });
    await recordSitePing(db(), { id: rows[1]?.id ?? "", seconds: 60, depth: 40, now: NOW });
    return rows;
  }

  it("counts visitors once a day, views, minutes and reads to the end", async () => {
    await seed();
    const stats = await loadSiteStats(db(), owner, "7d", NOW);
    expect(stats.range).toBe("7d");
    expect(stats.from).toBe("2027-01-04");
    expect(stats.to).toBe("2027-01-10");
    // Jan 10: visitors a, b, c (3). Jan 9: visitor a (1). A visitor who comes on two days counts twice.
    expect(stats.totals.visitors).toBe(4);
    expect(stats.totals.views).toBe(5);
    expect(stats.totals.minutes).toBe(3);
    expect(stats.totals.finished).toBe(1);
    expect(stats.totals.averageSeconds).toBe(90);
  });

  it("gives one row for every day, with zeros for quiet days", async () => {
    await seed();
    const stats = await loadSiteStats(db(), owner, "7d", NOW);
    expect(stats.days.map((day) => day.day)).toEqual([
      "2027-01-04",
      "2027-01-05",
      "2027-01-06",
      "2027-01-07",
      "2027-01-08",
      "2027-01-09",
      "2027-01-10",
    ]);
    expect(stats.days[0]).toEqual({ day: "2027-01-04", visitors: 0, views: 0, minutes: 0 });
    expect(stats.days[6]).toEqual({ day: "2027-01-10", visitors: 3, views: 4, minutes: 3 });
  });

  it("lists the top pages with the title of a post, and 'Home' for the front page", async () => {
    await seed();
    const { pages } = await loadSiteStats(db(), owner, "30d", NOW);
    expect(pages[0]).toMatchObject({
      path: "/welcome",
      title: "Welcome to the press",
      views: 4,
      finishedShare: 25,
    });
    expect(pages[1]).toMatchObject({ path: "/", title: "Home", views: 1 });
  });

  it("lists where visitors came from, countries and devices", async () => {
    await seed();
    const stats = await loadSiteStats(db(), owner, "30d", NOW);
    // Three visits came with no referrer (direct), and two from one site.
    expect(stats.sources).toEqual([
      { host: null, views: 3 },
      { host: "news.ycombinator.com", views: 2 },
    ]);
    expect(stats.countries[0]).toEqual({ country: "IN", views: 4 });
    expect(stats.devices).toEqual({ mobile: 1, tablet: 1, desktop: 3 });
  });

  it("does not count visits outside the range", async () => {
    await seed();
    await recordSiteView(db(), view({ at: new Date("2026-12-01T10:00:00Z"), visitor: "old" }));
    const week = await loadSiteStats(db(), owner, "7d", NOW);
    expect(week.totals.views).toBe(5);
    const quarter = await loadSiteStats(db(), owner, "90d", NOW);
    expect(quarter.totals.views).toBe(6);
  });

  it("gives zeros and empty lists for a site with no visits", async () => {
    const stats = await loadSiteStats(db(), owner, "30d", NOW);
    expect(stats.totals).toEqual({
      visitors: 0,
      views: 0,
      minutes: 0,
      finished: 0,
      averageSeconds: 0,
    });
    expect(stats.days).toHaveLength(30);
    expect(stats.pages).toEqual([]);
    expect(stats.sources).toEqual([]);
    expect(stats.devices).toEqual({ mobile: 0, tablet: 0, desktop: 0 });
  });

  it("is for the owner and editors only", async () => {
    const editor: Actor = { type: "user", id: "usr_editor", role: "editor" };
    await expect(loadSiteStats(db(), editor, "7d", NOW)).resolves.toBeTruthy();
    const refused: Actor[] = [
      { type: "user", id: "usr_author", role: "author" },
      { type: "user", id: "usr_reader", role: "reader" },
      { type: "agent_key", id: "key_1", scopes: ["stats:read", "posts:read"] },
      { type: "system" },
    ];
    for (const actor of refused) {
      const problem = await loadSiteStats(db(), actor, "7d", NOW).catch((error) => error);
      expect(problem).toBeInstanceOf(CoreError);
      expect((problem as CoreError).code).toBe("not_allowed");
    }
  });
});

describe("purgeSiteViews", () => {
  it("removes visits older than 90 days and keeps the rest", async () => {
    await recordSiteView(db(), view({ at: new Date("2026-10-01T10:00:00Z") }));
    await recordSiteView(db(), view({ at: new Date("2026-10-12T10:00:00Z") }));
    await recordSiteView(db(), view());
    // 90 days before Jan 10 is Oct 12. That day and later stay.
    expect(await purgeSiteViews(db(), NOW)).toBe(1);
    const left = await db().select().from(siteViews);
    expect(left.map((row) => row.day).sort()).toEqual(["2026-10-12", "2027-01-10"]);
  });
});
