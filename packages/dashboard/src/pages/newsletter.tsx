import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  Ban,
  CalendarClock,
  CircleCheck,
  CircleX,
  Loader,
  type LucideIcon,
  Mail,
} from "lucide-react";
import { useState } from "react";
import {
  anyOpen,
  canCancel,
  clickNote,
  deliveryNote,
  ISSUES_PAGE_SIZE,
  type IssueItem,
  type IssueStatusView,
  issueStatusView,
  issuesApi,
  issueWhen,
  NEWSLETTER_EMPTY,
  readersLabel,
  retryConfirmLabel,
  retryLabel,
} from "../lib/issues";
import { rangeLabel } from "../lib/posts";
import { ApiProblem } from "../lib/settings-api";
import { subscribersApi } from "../lib/subscribers";

const PAGE_BUTTON =
  "flex h-8 items-center rounded-md border border-control bg-raised px-3 text-[13px] font-medium text-ink hover:bg-hover disabled:opacity-50";
const HEADING = "text-2xl leading-8 font-semibold tracking-[-0.01em]";

const TONES: Record<IssueStatusView["tone"], { icon: LucideIcon; style: string }> = {
  waiting: { icon: CalendarClock, style: "border-subtle bg-selected text-accent-ink" },
  working: { icon: Loader, style: "border-subtle bg-element text-ink" },
  good: { icon: CircleCheck, style: "border-success-border bg-success-tint text-success-ink" },
  bad: { icon: CircleX, style: "border-danger-border bg-danger-tint text-danger-ink" },
  stopped: { icon: Ban, style: "border-subtle bg-element text-ink" },
};

function problemText(error: unknown): string {
  return error instanceof ApiProblem
    ? error.message
    : "Something went wrong. Reload the page and try again.";
}

/** Every status has an icon and a word, never colour alone. */
function StatusChip({ item }: { item: IssueItem }) {
  const view = issueStatusView(item);
  const { icon: Icon, style } = TONES[view.tone];
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs ${style}`}
    >
      <Icon size={11} aria-hidden />
      {view.label}
    </span>
  );
}

/** The buttons of one row: stop a send that waits for its time, or start a stopped one again. */
function RowActions({ item, readers }: { item: IssueItem; readers: number | null }) {
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState<"cancel" | "retry" | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const done = {
    onSuccess: () => {
      setConfirming(null);
      void queryClient.invalidateQueries({ queryKey: ["issues"] });
    },
    onError: (error: unknown) => {
      setProblem(problemText(error));
      void queryClient.invalidateQueries({ queryKey: ["issues"] });
    },
  };
  const cancel = useMutation({ mutationFn: () => issuesApi.cancel(item.id), ...done });
  const retry = useMutation({ mutationFn: () => issuesApi.retry(item.id), ...done });
  const again = retryLabel(item);
  const busy = cancel.isPending || retry.isPending;

  if (!canCancel(item) && again === null) return null;
  return (
    <div className="flex flex-col items-start gap-2">
      {confirming === "cancel" ? (
        <>
          <p className="text-xs text-muted">
            Cancel this send? Your readers will not get the email.
          </p>
          <span className="flex gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => cancel.mutate()}
              className={PAGE_BUTTON}
            >
              Yes, cancel the send
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirming(null)}
              className={PAGE_BUTTON}
            >
              Keep it
            </button>
          </span>
        </>
      ) : confirming === "retry" ? (
        <span className="flex gap-2">
          <button
            type="button"
            disabled={busy || readers === null}
            onClick={() => retry.mutate()}
            className="flex h-8 items-center rounded-md bg-accent px-3 text-[13px] font-medium text-on-accent hover:bg-accent-hover disabled:opacity-50"
          >
            {readers === null ? "Send" : retryConfirmLabel(readers, item)}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => setConfirming(null)}
            className={PAGE_BUTTON}
          >
            Not now
          </button>
        </span>
      ) : (
        <span className="flex gap-2">
          {canCancel(item) ? (
            <button
              type="button"
              onClick={() => {
                setProblem(null);
                setConfirming("cancel");
              }}
              className={PAGE_BUTTON}
            >
              Cancel send
            </button>
          ) : null}
          {again ? (
            <button
              type="button"
              onClick={() => {
                setProblem(null);
                setConfirming("retry");
              }}
              className={PAGE_BUTTON}
            >
              {again}
            </button>
          ) : null}
        </span>
      )}
      {problem ? (
        <p role="alert" className="text-xs text-danger-ink">
          {problem}
        </p>
      ) : null}
    </div>
  );
}

function Row({ item, readers }: { item: IssueItem; readers: number | null }) {
  return (
    <tr className="border-b border-subtle align-top hover:bg-hover">
      <td className="py-2.5 pr-3">
        <Link to="/posts/$id" params={{ id: item.postId }} className="font-medium hover:underline">
          {item.postTitle}
        </Link>
        {item.status === "failed" && item.failure ? (
          <p className="mt-1 text-xs text-danger-ink">{item.failure}</p>
        ) : null}
      </td>
      <td className="py-2.5 pr-3">
        <StatusChip item={item} />
      </td>
      <td className="py-2.5 pr-3 whitespace-nowrap text-muted">{issueWhen(item)}</td>
      <td className="py-2.5 pr-3 whitespace-nowrap text-muted">
        {item.recipientCount === null ? "–" : readersLabel(item.recipientCount)}
        {deliveryNote(item) ? (
          <p className="mt-1 whitespace-normal text-xs">{deliveryNote(item)}</p>
        ) : null}
        {clickNote(item) ? (
          <p className="mt-1 whitespace-normal text-xs">{clickNote(item)}</p>
        ) : null}
      </td>
      <td className="py-2.5">
        <RowActions item={item} readers={readers} />
      </td>
    </tr>
  );
}

/** The Newsletter page: every issue, newest first, with where each one stands. */
export function Newsletter() {
  // Cursors of the pages already seen. The last one is the page on screen.
  const [cursors, setCursors] = useState<(string | null)[]>([null]);
  const cursor = cursors[cursors.length - 1] ?? null;
  const list = useQuery({
    queryKey: ["issues", "list", cursor],
    queryFn: () => issuesApi.list(cursor),
    placeholderData: keepPreviousData,
    // A send takes a short while. Look again until nothing is waiting or going out.
    refetchInterval: (query) =>
      query.state.data && anyOpen(query.state.data.data) ? 10_000 : false,
  });
  const counts = useQuery({ queryKey: ["subscribers", "count"], queryFn: subscribersApi.count });
  const readers = counts.data ? counts.data.byStatus.confirmed : null;
  const start = (cursors.length - 1) * ISSUES_PAGE_SIZE;

  return (
    <div className="px-8 py-6">
      <h1 className={HEADING}>Newsletter</h1>
      <p className="mt-1 text-[13px] text-muted">
        Each issue is one post, emailed once to your confirmed readers.
      </p>

      {list.isError && !list.data ? (
        <p role="alert" className="mt-6 text-[13px] text-danger-ink">
          {problemText(list.error)}{" "}
          <button type="button" onClick={() => list.refetch()} className="underline">
            Try again
          </button>
        </p>
      ) : null}
      {list.isPending ? <p className="mt-6 text-[13px] text-muted">Loading issues…</p> : null}
      {list.isError && list.data ? (
        <p role="alert" className="mt-3 text-xs text-danger-ink">
          {problemText(list.error)}
        </p>
      ) : null}

      {list.data && list.data.data.length === 0 && cursors.length === 1 ? (
        <div className="mx-auto mt-24 flex max-w-sm flex-col items-center text-center">
          <span className="mb-4 inline-flex size-10 items-center justify-center rounded-lg bg-element text-muted">
            <Mail size={20} strokeWidth={1.5} aria-hidden />
          </span>
          <h2 className="text-base font-semibold">{NEWSLETTER_EMPTY.title}</h2>
          <p className="mt-1 text-[13px] text-muted">{NEWSLETTER_EMPTY.text}</p>
        </div>
      ) : null}

      {list.data && list.data.data.length > 0 ? (
        <>
          <table className="mt-4 w-full table-fixed text-left text-[13px]">
            <thead>
              <tr className="border-b border-subtle text-xs text-muted">
                <th scope="col" className="py-2 pr-3 font-medium">
                  Post
                </th>
                <th scope="col" className="w-44 py-2 pr-3 font-medium">
                  Status
                </th>
                <th scope="col" className="w-56 py-2 pr-3 font-medium">
                  When
                </th>
                <th scope="col" className="w-48 py-2 pr-3 font-medium">
                  Readers
                </th>
                <th scope="col" className="w-64 py-2 font-medium">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {list.data.data.map((item) => (
                <Row key={item.id} item={item} readers={readers} />
              ))}
            </tbody>
          </table>
          <div className="mt-3 flex items-center justify-between text-xs text-muted">
            <p>{rangeLabel(start, list.data.data.length, null)}</p>
            <div className="flex gap-2">
              <button
                type="button"
                className={PAGE_BUTTON}
                disabled={cursors.length === 1}
                onClick={() => setCursors((pages) => pages.slice(0, -1))}
              >
                Previous
              </button>
              <button
                type="button"
                className={PAGE_BUTTON}
                disabled={!list.data.nextCursor}
                onClick={() => {
                  const next = list.data?.nextCursor;
                  if (next) setCursors((pages) => [...pages, next]);
                }}
              >
                Next
              </button>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
