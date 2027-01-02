import {
  Alert,
  Button,
  type Column,
  DataTable,
  EmptyState,
  Page,
  PageHeader,
  Pill,
  Select,
  Skeleton,
} from "@altpress/ui";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Check, Cog, History, KeyRound, User } from "lucide-react";
import { useState } from "react";
import {
  type ActivityEntry,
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

function problemText(error: unknown): string {
  return error instanceof ApiProblem
    ? error.message
    : "Something went wrong. Reload the page and try again.";
}

/** An agent key is teal, a person is indigo, AltPress is grey. The word is there for screen readers. */
function Who({ entry }: { entry: ActivityEntry }) {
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

const COLUMNS: Column<ActivityEntry>[] = [
  {
    key: "when",
    header: "When",
    width: "w-44",
    cell: (entry) => <span className="text-muted">{whenLabel(entry.at)}</span>,
  },
  { key: "who", header: "Who", width: "w-48", cell: (entry) => <Who entry={entry} /> },
  { key: "what", header: "What happened", cell: (entry) => describe(entry) },
  {
    key: "result",
    header: "Result",
    align: "right",
    width: "w-28",
    cell: () => (
      <Pill tone="success" icon={Check}>
        Done
      </Pill>
    ),
  },
];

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
    <Page>
      <PageHeader
        title="Activity log"
        description="Every action by you, your team and your agents, newest first."
      />

      <div className="mb-4 flex flex-wrap gap-3">
        <div className="w-44">
          <Select
            aria-label="Who"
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
          </Select>
        </div>
        <div className="w-44">
          <Select
            aria-label="Kind"
            value={filters.kind}
            onChange={(event) => setFilters({ ...filters, kind: event.target.value })}
          >
            {KIND_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
        </div>
        <div className="w-44">
          <Select
            aria-label="Time"
            value={filters.days}
            onChange={(event) => setFilters({ ...filters, days: Number(event.target.value) })}
          >
            {RANGE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
        </div>
      </div>

      {log.isPending ? (
        <>
          <p role="status" className="sr-only">
            Loading the log…
          </p>
          <Skeleton rows={5} />
        </>
      ) : null}

      {log.isError ? (
        <Alert
          kind="danger"
          actions={
            <Button size="sm" onClick={() => log.refetch()}>
              Try again
            </Button>
          }
        >
          {problemText(log.error)}
        </Alert>
      ) : null}

      {log.isSuccess && entries.length === 0 ? (
        <EmptyState icon={History} title="Nothing in this time">
          Try a longer time or clear the filters.
        </EmptyState>
      ) : null}

      {entries.length > 0 ? (
        <DataTable label="Activity" columns={COLUMNS} rows={entries} rowKey={(entry) => entry.id} />
      ) : null}

      {log.hasNextPage ? (
        <div className="mt-4">
          <Button size="sm" onClick={() => log.fetchNextPage()} disabled={log.isFetchingNextPage}>
            {log.isFetchingNextPage ? "Loading…" : "Show older entries"}
          </Button>
        </div>
      ) : null}
    </Page>
  );
}
