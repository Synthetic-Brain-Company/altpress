import { afterEach, describe, expect, it, vi } from "vitest";
import {
  chartBars,
  countryLabel,
  deviceRows,
  hasVisits,
  pageLabel,
  RANGES,
  readTime,
  type SiteStats,
  shortDay,
  siteStatsApi,
  sourceLabel,
  statTiles,
} from "./site-stats";

function stats(over: Partial<SiteStats> = {}): SiteStats {
  return {
    range: "30d",
    from: "2026-12-04",
    to: "2027-01-02",
    totals: { visitors: 1240, views: 3100, minutes: 410, finished: 620, averageSeconds: 95 },
    days: [],
    pages: [],
    sources: [],
    countries: [],
    devices: { mobile: 60, tablet: 10, desktop: 30 },
    ...over,
  };
}

afterEach(() => vi.restoreAllMocks());

describe("RANGES", () => {
  it("offers 7, 30 and 90 days, the ranges the site keeps", () => {
    expect(RANGES.map((range) => range.value)).toEqual(["7d", "30d", "90d"]);
    expect(RANGES.map((range) => range.label)).toEqual(["7 days", "30 days", "90 days"]);
  });
});

describe("statTiles", () => {
  it("leads with visitors, page views, minutes read and reads to the end", () => {
    expect(statTiles(stats())).toEqual([
      { label: "Visitors", value: "1,240", note: "A person counts once a day" },
      { label: "Page views", value: "3,100", note: "Every visit to a page" },
      { label: "Minutes read", value: "410", note: "Average 1 min 35 s when someone read" },
      { label: "Read to the end", value: "20%", note: "620 of 3,100 views" },
    ]);
  });

  it("says so plainly when there are no visits", () => {
    const empty = statTiles(
      stats({ totals: { visitors: 0, views: 0, minutes: 0, finished: 0, averageSeconds: 0 } }),
    );
    expect(empty.map((tile) => tile.value)).toEqual(["0", "0", "0", "0%"]);
    expect(empty[2]?.note).toBe("No reading time yet");
  });
});

describe("readTime", () => {
  it("shows seconds, then minutes and seconds", () => {
    expect(readTime(0)).toBe("0 s");
    expect(readTime(45)).toBe("45 s");
    expect(readTime(60)).toBe("1 min");
    expect(readTime(95)).toBe("1 min 35 s");
    expect(readTime(600)).toBe("10 min");
  });
});

describe("sourceLabel", () => {
  it("names a site, and calls a visit with no referrer direct", () => {
    expect(sourceLabel("news.ycombinator.com")).toBe("news.ycombinator.com");
    expect(sourceLabel(null)).toBe("Direct or unknown");
  });
});

describe("countryLabel", () => {
  it("shows the name of the country, and the code when it has no name", () => {
    expect(countryLabel("IN")).toBe("India");
    expect(countryLabel("US")).toBe("United States");
  });
});

describe("pageLabel", () => {
  it("shows the title, or the address when the page has no title", () => {
    expect(pageLabel({ path: "/welcome", title: "Welcome to the press" })).toBe(
      "Welcome to the press",
    );
    expect(pageLabel({ path: "/tag/news", title: null })).toBe("/tag/news");
  });
});

describe("deviceRows", () => {
  it("gives a name and a share for each kind, in the order phone, computer, tablet", () => {
    expect(deviceRows({ mobile: 60, tablet: 10, desktop: 30 })).toEqual([
      { label: "Phone", views: 60, share: 60 },
      { label: "Computer", views: 30, share: 30 },
      { label: "Tablet", views: 10, share: 10 },
    ]);
  });

  it("gives zero shares when there are no views", () => {
    expect(deviceRows({ mobile: 0, tablet: 0, desktop: 0 }).map((row) => row.share)).toEqual([
      0, 0, 0,
    ]);
  });
});

describe("shortDay", () => {
  it("writes a day as day and month", () => {
    expect(shortDay("2027-01-02")).toBe("2 Jan");
    expect(shortDay("2026-12-14")).toBe("14 Dec");
  });
});

describe("chartBars", () => {
  it("scales each day to the busiest one, and keeps a small bar for a day with visitors", () => {
    const bars = chartBars([
      { day: "2027-01-01", visitors: 0, views: 0, minutes: 0 },
      { day: "2027-01-02", visitors: 1, views: 1, minutes: 0 },
      { day: "2027-01-03", visitors: 100, views: 120, minutes: 9 },
    ]);
    expect(bars.map((bar) => bar.height)).toEqual([0, 4, 100]);
    expect(bars[2]).toMatchObject({ label: "3 Jan", visitors: 100 });
  });

  it("gives no height when nobody came", () => {
    expect(
      chartBars([{ day: "2027-01-01", visitors: 0, views: 0, minutes: 0 }]).map(
        (bar) => bar.height,
      ),
    ).toEqual([0]);
  });
});

describe("hasVisits", () => {
  it("is false for a site with no views", () => {
    expect(hasVisits(stats({ totals: { ...stats().totals, views: 0 } }))).toBe(false);
    expect(hasVisits(stats())).toBe(true);
  });
});

describe("siteStatsApi.get", () => {
  it("asks for the range and gives the data", async () => {
    const fetchMock = vi.fn(
      async (..._args: unknown[]) =>
        new Response(JSON.stringify({ data: stats() }), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const data = await siteStatsApi.get("7d");
    expect(data.range).toBe("30d");
    expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/v1/analytics/site?range=7d");
  });
});
