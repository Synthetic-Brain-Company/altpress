import { type UseQueryResult, useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Bot, Circle, CircleCheck, Cog, Info, Mail, Newspaper, Pencil, User } from "lucide-react";
import {
  type ActivityPage,
  activityApi,
  DEFAULT_FILTERS,
  describe,
  whoView,
} from "../lib/activity";
import { ago, approvalsApi } from "../lib/approvals";
import {
  greeting,
  type LastSendCard,
  lastSendCard,
  type NeedsItem,
  needsYou,
  type SetupStep,
  setupPercent,
  setupSteps,
  subline,
  tiles,
} from "../lib/home";
import { type IssueItem, issuesApi } from "../lib/issues";
import { type PostCounts, postsApi } from "../lib/posts";
import { ownCounts } from "../lib/samples";
import { keysApi, settingsApi } from "../lib/settings-api";
import { subscribersApi } from "../lib/subscribers";
import { SampleBanner } from "./sample-banner";

const HEADING = "text-2xl leading-8 font-semibold tracking-[-0.01em]";
const CARD = "rounded-lg border border-subtle bg-raised";
const CARD_TITLE = "text-[13px] font-semibold";
const SMALL_BUTTON =
  "flex h-7 shrink-0 items-center rounded-md border border-control bg-raised px-3 text-xs font-medium text-ink hover:bg-hover";

/** The Home page: what needs the writer today. Only data that exists is shown. */
export function Home({ userName }: { userName: string | null }) {
  const scheduled = useQuery({
    queryKey: ["posts", "home", "scheduled"],
    queryFn: () => postsApi.list({ tab: "scheduled", search: "", cursor: null }),
  });
  const drafts = useQuery({
    queryKey: ["posts", "home", "draft"],
    queryFn: () => postsApi.list({ tab: "draft", search: "", cursor: null }),
  });
  const published = useQuery({
    queryKey: ["posts", "home", "published"],
    queryFn: () => postsApi.list({ tab: "published", search: "", cursor: null }),
  });
  const approvals = useQuery({ queryKey: ["approvals", "waiting"], queryFn: approvalsApi.waiting });
  // These three are owner only. For anyone else they fail, and their cards stay out of sight.
  const setup = useQuery({ queryKey: ["setup"], queryFn: settingsApi.setup, retry: false });
  const keys = useQuery({ queryKey: ["keys"], queryFn: keysApi.list, retry: false });
  // Owner and editor only. For anyone else they fail, and the reader numbers stay out of sight.
  const readers = useQuery({
    queryKey: ["subscribers", "count"],
    queryFn: subscribersApi.count,
    retry: false,
  });
  const issues = useQuery({
    queryKey: ["issues", "home"],
    queryFn: () => issuesApi.list(null),
    retry: false,
  });
  const activity = useQuery({
    queryKey: ["activity", "home"],
    queryFn: () => activityApi.list(DEFAULT_FILTERS, null),
    retry: false,
  });

  // Sample posts are not the writer's own, so the numbers on Home leave them out (D-151).
  const source = published.data ?? drafts.data ?? scheduled.data;
  const counts = source ? ownCounts(source.counts, source.sampleCounts) : undefined;
  const next = scheduled.data?.data[0] ?? null;
  const lastSend = issues.data?.data.find((issue) => issue.status === "sent") ?? null;
  const sendCard = lastSendCard(lastSend);

  return (
    <div className="px-8 py-6">
      <h1 className={HEADING}>{greeting(userName)}</h1>
      <p className="mt-1 text-[13px] text-muted">
        {scheduled.isPending ? "Loading…" : subline(next)}
      </p>

      <SampleBanner />

      <Tiles
        counts={counts}
        waiting={approvals.data?.counts.waiting}
        failed={published.isError}
        readers={
          readers.data
            ? { confirmed: readers.data.byStatus.confirmed, pending: readers.data.byStatus.pending }
            : null
        }
        lastSend={lastSend}
        readersLoading={readers.isPending || issues.isPending}
      />

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-4">
          <NeedsYou
            loading={approvals.isPending || drafts.isPending}
            failed={approvals.isError || drafts.isError}
            items={needsYou(approvals.data?.data ?? [], drafts.data?.data ?? [])}
            waiting={approvals.data?.counts.waiting ?? 0}
          />
          {sendCard ? <LastSend card={sendCard} /> : null}
        </div>
        <div className="flex flex-col gap-4">
          {setup.data && published.data ? (
            <FinishSetup
              steps={setupSteps({
                name: setup.data.name,
                resendConnected: setup.data.resendConnected,
                keyCount: keys.data ? keys.data.length : null,
                published: ownCounts(published.data.counts, published.data.sampleCounts).published,
              })}
            />
          ) : null}
          {activity.isError ? null : <Recent query={activity} />}
        </div>
      </div>
    </div>
  );
}

function Tiles({
  counts,
  waiting,
  failed,
  readers,
  lastSend,
  readersLoading,
}: {
  counts: PostCounts | undefined;
  waiting: number | undefined;
  failed: boolean;
  readers: { confirmed: number; pending: number } | null;
  lastSend: IssueItem | null;
  readersLoading: boolean;
}) {
  if (failed) {
    return (
      <p role="alert" className="mt-5 text-[13px] text-danger-ink">
        We could not load your numbers. Reload the page to try again.
      </p>
    );
  }
  // Wait for the reader numbers before drawing, so the row does not jump from two tiles to four.
  const list =
    counts && !readersLoading ? tiles({ counts, waiting: waiting ?? 0, readers, lastSend }) : null;
  return (
    <ul className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
      {(list ?? [0, 1, 2, 3].map(() => null)).map((tile, index) => (
        <li key={tile?.label ?? index} className={`${CARD} px-4 py-3`}>
          <p className="text-xs text-muted">{tile ? tile.label : "Loading…"}</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums">{tile ? tile.value : "–"}</p>
          {tile ? <p className="mt-0.5 text-xs text-muted">{tile.note}</p> : null}
        </li>
      ))}
    </ul>
  );
}

function LastSend({ card }: { card: LastSendCard }) {
  return (
    <section aria-labelledby="last-send" className={`${CARD} p-4`}>
      <div className="flex items-baseline justify-between gap-3">
        <h2
          id="last-send"
          className={`${CARD_TITLE} min-w-0 overflow-hidden text-ellipsis whitespace-nowrap`}
        >
          {card.title}
        </h2>
        <span className="flex shrink-0 gap-3 text-xs">
          <Link
            to="/newsletter/$id"
            params={{ id: card.issueId }}
            className="text-accent-ink underline"
          >
            View report
          </Link>
          <Link to="/newsletter" className="text-accent-ink underline">
            All sends
          </Link>
        </span>
      </div>
      <p className="mt-0.5 text-xs text-muted">{card.when}</p>
      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
        {card.stats.map((stat) => (
          <div key={stat.label}>
            <dt className="text-xs text-muted">{stat.label}</dt>
            <dd className="mt-0.5 text-lg font-semibold tabular-nums">{stat.value}</dd>
            {stat.note ? <dd className="text-xs text-muted">{stat.note}</dd> : null}
          </div>
        ))}
      </dl>
      {card.scannerNote ? (
        <p className="mt-3 flex items-start gap-1.5 border-t border-subtle pt-3 text-xs text-muted">
          <Info size={13} className="mt-px shrink-0" aria-hidden />
          {card.scannerNote}
        </p>
      ) : null}
    </section>
  );
}

function NeedsIcon({ kind }: { kind: NeedsItem["kind"] }) {
  const agent = kind !== "draft";
  const Icon = kind === "approval" ? Mail : kind === "agent-draft" ? Newspaper : Pencil;
  return (
    <span
      className={`flex size-7 shrink-0 items-center justify-center rounded-md border ${
        agent ? "border-transparent bg-agent-solid text-on-agent" : "border-subtle bg-element"
      }`}
    >
      <Icon size={14} aria-hidden />
    </span>
  );
}

function NeedsYou({
  loading,
  failed,
  items,
  waiting,
}: {
  loading: boolean;
  failed: boolean;
  items: NeedsItem[];
  waiting: number;
}) {
  return (
    <section aria-labelledby="needs-you" className={`${CARD} p-4`}>
      <div className="flex items-baseline justify-between">
        <h2 id="needs-you" className={CARD_TITLE}>
          Needs you
        </h2>
        {waiting > 0 ? (
          <Link to="/approvals" className="text-xs text-accent-ink underline">
            {waiting} waiting for approval
          </Link>
        ) : null}
      </div>
      {loading ? (
        <p className="mt-3 text-[13px] text-muted">Loading…</p>
      ) : failed ? (
        <p role="alert" className="mt-3 text-[13px] text-danger-ink">
          We could not load this list. Reload the page to try again.
        </p>
      ) : items.length === 0 ? (
        <p className="mt-3 text-[13px] text-muted">
          Nothing needs you right now. New drafts and requests from agents show up here.
        </p>
      ) : (
        <ul className="mt-2 divide-y divide-[var(--border-subtle)]">
          {items.map((item) => (
            <li key={item.key} className="flex items-center gap-3 py-3">
              <NeedsIcon kind={item.kind} />
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2 text-[13px] font-medium">
                  <span className="overflow-hidden text-ellipsis whitespace-nowrap">
                    {item.title}
                  </span>
                  {item.kind === "approval" ? (
                    <span className="shrink-0 rounded-full border border-subtle bg-element px-2 py-0.5 text-xs font-normal">
                      Needs approval
                    </span>
                  ) : item.kind === "agent-draft" ? (
                    <span className="shrink-0 rounded-full bg-agent-solid px-2 py-0.5 text-xs font-normal text-on-agent">
                      Agent draft
                    </span>
                  ) : null}
                </p>
                <p className="mt-0.5 text-xs text-muted">{item.note}</p>
              </div>
              {item.postId ? (
                <Link to="/posts/$id" params={{ id: item.postId }} className={SMALL_BUTTON}>
                  {item.button}
                </Link>
              ) : (
                <Link to="/approvals" className={SMALL_BUTTON}>
                  {item.button}
                </Link>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function FinishSetup({ steps }: { steps: SetupStep[] }) {
  const done = steps.filter((step) => step.done).length;
  if (done === steps.length) return null;
  return (
    <section aria-labelledby="finish-setup" className={`${CARD} p-4`}>
      <div className="flex items-baseline justify-between">
        <h2 id="finish-setup" className={CARD_TITLE}>
          Finish setting up
        </h2>
        <span className="text-xs text-muted">
          {done} of {steps.length} done
        </span>
      </div>
      <div
        role="progressbar"
        aria-label="Setup progress"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={setupPercent(steps)}
        className="mt-3 h-1.5 overflow-hidden rounded-full bg-element"
      >
        <div className="h-full bg-accent" style={{ width: `${setupPercent(steps)}%` }} />
      </div>
      <ul className="mt-3 space-y-2">
        {steps.map((step) => (
          <li key={step.title} className="flex items-center gap-2 text-[13px]">
            {step.done ? (
              <CircleCheck size={15} aria-hidden className="shrink-0 text-success-ink" />
            ) : (
              <Circle size={15} aria-hidden className="shrink-0 text-muted" />
            )}
            {step.done ? (
              <span>
                {step.title}
                <span className="sr-only"> (done)</span>
              </span>
            ) : (
              <Link to={step.to} className="font-medium text-accent-ink underline">
                {step.title}
              </Link>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

const WHO_ICON = { person: User, agent: Bot, system: Cog } as const;

function Recent({ query }: { query: UseQueryResult<ActivityPage> }) {
  const rows = query.data?.data.slice(0, 5) ?? [];
  return (
    <section aria-labelledby="recent-activity" className={`${CARD} p-4`}>
      <div className="flex items-baseline justify-between">
        <h2 id="recent-activity" className={CARD_TITLE}>
          Recent activity
        </h2>
        <Link to="/agents/activity" className="text-xs text-accent-ink underline">
          Full log
        </Link>
      </div>
      {query.isPending ? (
        <p className="mt-3 text-[13px] text-muted">Loading…</p>
      ) : rows.length === 0 ? (
        <p className="mt-3 text-[13px] text-muted">Nothing has happened in the last 7 days.</p>
      ) : (
        <ul className="mt-3 space-y-3">
          {rows.map((entry) => {
            const who = whoView(entry);
            const Icon = WHO_ICON[who.kind];
            return (
              <li key={entry.id} className="flex items-center gap-2 text-[13px]">
                <span
                  className={`flex size-5 shrink-0 items-center justify-center rounded-md ${
                    who.kind === "agent"
                      ? "bg-agent-solid text-on-agent"
                      : "border border-subtle bg-element"
                  }`}
                >
                  <Icon size={12} aria-hidden />
                </span>
                <span className="min-w-0 flex-1 overflow-hidden text-ellipsis whitespace-nowrap">
                  {who.kind === "agent" ? <span className="sr-only">Agent: </span> : null}
                  {who.name}: {describe(entry)}
                </span>
                <span className="shrink-0 text-xs text-muted">{ago(entry.at)}</span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
