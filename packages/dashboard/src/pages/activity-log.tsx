import { useInfiniteQuery } from "@tanstack/react-query";
import { Check, Cog, KeyRound, User } from "lucide-react";
import { useState } from "react";
import {
  type ActivityFilters,
  activityApi,
  DEFAULT_FILTERS,
  describe,
  KIND_OPTIONS,
  RANGE_OPTIONS,
  WHO_OPTIONS,
  whenLabel,
  whoView,
} from "../lib/activity";
import { ApiProblem } from "../lib/settings-api";

const SELECT =
  "h-8 rounded-full border border-control bg-raised px-3 text-[13px] text-ink hover:bg-hover";

function problemText(error: unknown): string {
  return error instanceof ApiProblem
    ? error.message
    : "Something went wrong. Reload the page and try again.";
}

/** An agent key is teal, a person is indigo, AltPress is grey. The word is there for screen readers. */
function Who({ entry }: { entry: Parameters<typeof whoView>[0] }) {
  const view = whoView(entry);
  const Icon = view.kind === "agent" ? KeyRound : view.kind === "system" ? Cog : User;
  const tone =
    view.kind === "agent"
      ? "bg-agent-solid text-on-agent"
      : view.kind === "person"
        ? "bg-selected text-accent-ink"
        : "bg-element text-muted";
  return (
    <span className="flex items-center gap-2">
      <span className={`flex size-5 shrink-0 items-center justify-center rounded ${tone}`}>
        <Icon size={12} aria-hidden />
      </span>
      <span className="sr-only">
        {view.kind === "agent" ? "Agent key: " : view.kind === "person" ? "Person: " : "System: "}
      </span>
      <span className="overflow-hidden text-ellipsis whitespace-nowrap">{view.name}</span>
    </span>
  );
}

/** The activity log: every action by people, agent keys and AltPress, newest first. */
export function ActivityLog() {
  const [filters, setFilters] = useState<ActivityFilters>(DEFAULT_FILTERS);
  const log = useInfiniteQuery({
    queryKey: ["activity", filters],
    queryFn: ({ pageParam }) => activityApi.list(filters, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
  });
  const entries = log.data?.pages.flatMap((page) => page.data) ?? [];

  return (
    <div className="px-8 py-6">
      <h1 className="text-2xl leading-8 font-semibold tracking-[-0.01em]">Activity log</h1>
      <p className="mt-1 text-[13px] text-muted">
        Every action by you, your team and your agents, newest first.
      </p>

      <div className="mt-4 flex flex-wrap gap-2">
        <select
          aria-label="Who"
          className={SELECT}
          value={filters.who}
          onChange={(event) =>
            setFilters({ ...filters, who: event.target.value as ActivityFilters["who"] })
          }
        >
          {WHO_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <select
          aria-label="Kind"
          className={SELECT}
          value={filters.kind}
          onChange={(event) => setFilters({ ...filters, kind: event.target.value })}
        >
          {KIND_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <select
          aria-label="Time"
          className={SELECT}
          value={filters.days}
          onChange={(event) => setFilters({ ...filters, days: Number(event.target.value) })}
        >
          {RANGE_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </div>

      {log.isPending ? <p className="mt-6 text-[13px] text-muted">Loading the log…</p> : null}

      {log.isError ? (
        <p role="alert" className="mt-6 text-[13px] text-danger-ink">
          {problemText(log.error)}{" "}
          <button type="button" onClick={() => log.refetch()} className="underline">
            Try again
          </button>
        </p>
      ) : null}

      {log.isSuccess && entries.length === 0 ? (
        <p className="mt-10 text-center text-[13px] text-muted">
          Nothing in this time. Try a longer time or clear the filters.
        </p>
      ) : null}

      {entries.length > 0 ? (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[40rem] table-fixed text-left text-[13px]">
            <thead>
              <tr className="border-b border-subtle bg-element text-xs text-muted">
                <th scope="col" className="w-44 px-2 py-2 font-medium">
                  When
                </th>
                <th scope="col" className="w-48 px-2 py-2 font-medium">
                  Who
                </th>
                <th scope="col" className="px-2 py-2 font-medium">
                  What happened
                </th>
                <th scope="col" className="w-24 px-2 py-2 text-right font-medium">
                  Result
                </th>
              </tr>
            </thead>
            <tbody>
              {entries.map((entry) => (
                <tr key={entry.id} className="border-b border-subtle">
                  <td className="px-2 py-2.5 whitespace-nowrap text-muted">
                    {whenLabel(entry.at)}
                  </td>
                  <td className="overflow-hidden px-2 py-2.5">
                    <Who entry={entry} />
                  </td>
                  <td className="overflow-hidden px-2 py-2.5 text-ellipsis whitespace-nowrap">
                    {describe(entry)}
                  </td>
                  <td className="px-2 py-2.5 text-right">
                    <span className="inline-flex items-center gap-1 rounded-full border border-success-border bg-success-tint px-2 py-0.5 text-xs text-success-ink">
                      <Check size={11} aria-hidden />
                      Done
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {log.hasNextPage ? (
        <button
          type="button"
          onClick={() => log.fetchNextPage()}
          disabled={log.isFetchingNextPage}
          className="mt-4 flex h-8 items-center rounded-md border border-control bg-raised px-3 text-[13px] font-medium text-ink hover:bg-hover disabled:opacity-60"
        >
          {log.isFetchingNextPage ? "Loading…" : "Show older entries"}
        </button>
      ) : null}
    </div>
  );
}
