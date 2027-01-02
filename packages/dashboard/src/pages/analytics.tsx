import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ApiProblem } from "../lib/settings-api";
import {
  chartBars,
  countryLabel,
  deviceRows,
  hasVisits,
  pageLabel,
  RANGES,
  readTime,
  type SiteStats,
  type StatsRange,
  siteStatsApi,
  sourceLabel,
  statTiles,
} from "../lib/site-stats";

const HEADING = "text-2xl leading-8 font-semibold tracking-[-0.01em]";
const CARD = "rounded-lg border border-subtle bg-raised p-4";

function problemText(error: unknown): string {
  return error instanceof ApiProblem
    ? error.message
    : "Something went wrong. Reload the page and try again.";
}

/** A list of names with a number at the right and a bar under each, like "Where readers came from". */
function Breakdown({
  id,
  title,
  rows,
  empty,
}: {
  id: string;
  title: string;
  rows: { key: string; label: string; views: number }[];
  empty: string;
}) {
  const busiest = Math.max(...rows.map((row) => row.views), 1);
  return (
    <section aria-labelledby={id} className={CARD}>
      <h2 id={id} className="text-base font-semibold">
        {title}
      </h2>
      {rows.length === 0 ? (
        <p className="mt-2 text-[13px] text-muted">{empty}</p>
      ) : (
        <ul className="mt-3 flex flex-col gap-2.5">
          {rows.map((row) => (
            <li key={row.key} className="text-[13px]">
              <div className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 overflow-hidden text-ellipsis whitespace-nowrap">
                  {row.label}
                </span>
                <span className="shrink-0 text-muted">{row.views.toLocaleString("en-US")}</span>
              </div>
              <div className="mt-1 h-1 rounded-full bg-element" aria-hidden>
                <div
                  className="h-1 rounded-full bg-accent"
                  style={{ width: `${Math.max((row.views / busiest) * 100, 2)}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Chart({ stats }: { stats: SiteStats }) {
  const bars = chartBars(stats.days);
  const busiest =
    bars.length === 0
      ? undefined
      : bars.reduce((best, bar) => (bar.visitors > best.visitors ? bar : best));
  return (
    <section aria-labelledby="chart-title" className={`${CARD} mt-4`}>
      <h2 id="chart-title" className="text-base font-semibold">
        Visitors each day
      </h2>
      <div
        role="img"
        aria-label={
          busiest && busiest.visitors > 0
            ? `Bar chart of visitors for each day. The busiest day was ${busiest.label}, with ${busiest.visitors.toLocaleString("en-US")} visitors.`
            : "Bar chart of visitors for each day. Nobody visited in this time."
        }
        className="mt-3 flex h-36 items-end gap-px"
      >
        {bars.map((bar) => (
          <div
            key={bar.day}
            className="flex h-full min-w-0 flex-1 items-end"
            title={`${bar.label}: ${bar.visitors} visitors`}
          >
            <div className="w-full rounded-t-sm bg-accent" style={{ height: `${bar.height}%` }} />
          </div>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-xs text-muted" aria-hidden>
        <span>{bars[0]?.label}</span>
        <span>{bars.at(-1)?.label}</span>
      </div>
      <p className="mt-2 text-xs text-muted">
        Spikes are often the days you sent a newsletter or shared a post.
      </p>
    </section>
  );
}

/**
 * Analytics (docs/SCREENS.md, screen 14), the website half: visitors, page views, reading time,
 * the busiest pages, where readers came from, their countries and devices. Counted on the writer's
 * own domain with no cookies, so it says what it leaves out (D-171).
 */
export function AnalyticsPage() {
  const [range, setRange] = useState<StatsRange>("30d");
  const stats = useQuery({
    queryKey: ["analytics", "site", range],
    queryFn: () => siteStatsApi.get(range),
  });
  const data = stats.data;

  return (
    <div className="px-4 py-6 lg:px-8">
      <h1 className={HEADING}>Analytics</h1>
      <p className="mt-1 text-[13px] text-muted">
        Counted on your own domain, with no cookies and no outside trackers. Robots are left out.
      </p>

      <fieldset className="m-0 mt-4 flex gap-2 border-0 p-0">
        <legend className="sr-only">Time range</legend>
        {RANGES.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={range === option.value}
            onClick={() => setRange(option.value)}
            className={`h-8 rounded-full border px-3 text-[13px] ${
              range === option.value
                ? "border-accent bg-selected text-accent-ink"
                : "border-control bg-raised text-ink hover:bg-hover"
            }`}
          >
            {option.label}
          </button>
        ))}
      </fieldset>

      {stats.isPending ? <p className="mt-6 text-[13px] text-muted">Loading the numbers…</p> : null}
      {stats.isError ? (
        <p role="alert" className="mt-6 text-[13px] text-danger-ink">
          {problemText(stats.error)}{" "}
          <button type="button" onClick={() => stats.refetch()} className="underline">
            Try again
          </button>
        </p>
      ) : null}

      {data ? (
        <>
          <ul className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {statTiles(data).map((tile) => (
              <li key={tile.label} className={CARD}>
                <p className="text-xs text-muted">{tile.label}</p>
                <p className="mt-1 text-xl font-semibold text-ink">{tile.value}</p>
                <p className="mt-1 text-xs text-muted">{tile.note}</p>
              </li>
            ))}
          </ul>

          {hasVisits(data) ? (
            <>
              <Chart stats={data} />

              <section aria-labelledby="pages-title" className={`${CARD} mt-4`}>
                <h2 id="pages-title" className="text-base font-semibold">
                  Top pages
                </h2>
                <ul className="mt-3 flex flex-col divide-y divide-subtle">
                  {data.pages.map((page) => (
                    <li key={page.path} className="py-2.5 text-[13px]">
                      <p className="overflow-hidden font-medium text-ellipsis whitespace-nowrap">
                        {pageLabel(page)}
                      </p>
                      <p className="mt-0.5 text-xs text-muted">
                        {page.views.toLocaleString("en-US")} views ·{" "}
                        {page.minutes.toLocaleString("en-US")} min read · {page.finishedShare}% read
                        to the end
                      </p>
                    </li>
                  ))}
                </ul>
              </section>

              <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
                <Breakdown
                  id="sources-title"
                  title="Where readers came from"
                  rows={data.sources.map((source) => ({
                    key: source.host ?? "direct",
                    label: sourceLabel(source.host),
                    views: source.views,
                  }))}
                  empty="No visits yet."
                />
                <Breakdown
                  id="countries-title"
                  title="Countries"
                  rows={data.countries.map((country) => ({
                    key: country.country,
                    label: countryLabel(country.country),
                    views: country.views,
                  }))}
                  empty="No countries yet."
                />
                <Breakdown
                  id="devices-title"
                  title="Devices"
                  rows={deviceRows(data.devices).map((device) => ({
                    key: device.label,
                    label: `${device.label} (${device.share}%)`,
                    views: device.views,
                  }))}
                  empty="No visits yet."
                />
              </div>

              <p className="mt-4 max-w-2xl text-xs text-muted">
                A visitor is a browser seen on one day. Someone who comes on three days counts three
                times, because nothing links one day to the next. Average reading time is{" "}
                {readTime(data.totals.averageSeconds)} for the views where someone read. Visits are
                kept for 90 days.
              </p>
            </>
          ) : (
            <section className={`${CARD} mt-5`}>
              <h2 className="text-base font-semibold">No visits yet</h2>
              <p className="mt-1 max-w-xl text-[13px] text-muted">
                Every visit to your public pages is counted from now on. Open your site in another
                browser to see the first one here. Your own visits count too, because the script
                cannot tell you from a reader without a cookie.
              </p>
            </section>
          )}
        </>
      ) : null}
    </div>
  );
}
