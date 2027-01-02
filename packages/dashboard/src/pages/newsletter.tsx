import {
  Alert,
  Button,
  type Column,
  DataTable,
  EmptyState,
  InlineError,
  Page,
  PageHeader,
  Pager,
  Skeleton,
} from "@altpress/ui";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Mail } from "lucide-react";
import { useState } from "react";
import { IssueStatusChip } from "../components/issue-status-chip";
import {
  anyOpen,
  canCancel,
  clickNote,
  deliveryNote,
  ISSUES_PAGE_SIZE,
  type IssueItem,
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

function problemText(error: unknown): string {
  return error instanceof ApiProblem
    ? error.message
    : "Something went wrong. Reload the page and try again.";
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
          <p className="text-caption text-muted">
            Cancel this send? Your readers will not get the email.
          </p>
          <span className="flex gap-2">
            <Button size="sm" disabled={busy} onClick={() => cancel.mutate()}>
              Yes, cancel the send
            </Button>
            <Button size="sm" disabled={busy} onClick={() => setConfirming(null)}>
              Keep it
            </Button>
          </span>
        </>
      ) : confirming === "retry" ? (
        <span className="flex gap-2">
          <Button
            size="sm"
            kind="primary"
            disabled={busy || readers === null}
            onClick={() => retry.mutate()}
          >
            {readers === null ? "Send" : retryConfirmLabel(readers, item)}
          </Button>
          <Button size="sm" disabled={busy} onClick={() => setConfirming(null)}>
            Not now
          </Button>
        </span>
      ) : (
        <span className="flex gap-2">
          {canCancel(item) ? (
            <Button
              size="sm"
              onClick={() => {
                setProblem(null);
                setConfirming("cancel");
              }}
            >
              Cancel send
            </Button>
          ) : null}
          {again ? (
            <Button
              size="sm"
              onClick={() => {
                setProblem(null);
                setConfirming("retry");
              }}
            >
              {again}
            </Button>
          ) : null}
        </span>
      )}
      {problem ? <InlineError>{problem}</InlineError> : null}
    </div>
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

  const columns: Column<IssueItem>[] = [
    {
      key: "post",
      header: "Post",
      wrap: true,
      cell: (item) => (
        <>
          <Link
            to="/posts/$id"
            params={{ id: item.postId }}
            className="font-medium hover:underline"
          >
            {item.postTitle}
          </Link>
          {item.status === "sent" ? (
            <p className="mt-1 text-caption">
              <Link
                to="/newsletter/$id"
                params={{ id: item.id }}
                className="text-accent-ink underline"
              >
                View report
                <span className="sr-only"> for {item.postTitle}</span>
              </Link>
            </p>
          ) : null}
          {item.status === "failed" && item.failure ? (
            <p className="mt-1 text-caption text-danger-ink">{item.failure}</p>
          ) : null}
        </>
      ),
    },
    {
      key: "status",
      header: "Status",
      width: "w-44",
      cell: (item) => <IssueStatusChip item={item} />,
    },
    {
      key: "when",
      header: "When",
      width: "w-56",
      cell: (item) => <span className="text-muted">{issueWhen(item)}</span>,
    },
    {
      key: "readers",
      header: "Readers",
      width: "w-48",
      wrap: true,
      cell: (item) => (
        <span className="text-muted">
          {item.recipientCount === null ? "–" : readersLabel(item.recipientCount)}
          {deliveryNote(item) ? <p className="mt-1 text-caption">{deliveryNote(item)}</p> : null}
          {clickNote(item) ? <p className="mt-1 text-caption">{clickNote(item)}</p> : null}
        </span>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      headerHidden: true,
      width: "w-64",
      wrap: true,
      cell: (item) => <RowActions item={item} readers={readers} />,
    },
  ];

  return (
    <Page>
      <PageHeader
        title="Newsletter"
        description="Each issue is one post, emailed once to your confirmed readers."
      />

      {list.isError && !list.data ? (
        <Alert
          kind="danger"
          actions={
            <Button size="sm" onClick={() => list.refetch()}>
              Try again
            </Button>
          }
        >
          {problemText(list.error)}
        </Alert>
      ) : null}
      {list.isPending ? <Skeleton rows={4} /> : null}
      {list.isError && list.data ? <InlineError>{problemText(list.error)}</InlineError> : null}

      {list.data && list.data.data.length === 0 && cursors.length === 1 ? (
        <EmptyState icon={Mail} title={NEWSLETTER_EMPTY.title}>
          {NEWSLETTER_EMPTY.text}
        </EmptyState>
      ) : null}

      {list.data && list.data.data.length > 0 ? (
        <>
          <DataTable
            label="Issues"
            columns={columns}
            rows={list.data.data}
            rowKey={(item) => item.id}
          />
          <Pager
            summary={rangeLabel(start, list.data.data.length, null)}
            canPrevious={cursors.length > 1}
            canNext={Boolean(list.data.nextCursor)}
            onPrevious={() => setCursors((pages) => pages.slice(0, -1))}
            onNext={() => {
              const next = list.data?.nextCursor;
              if (next) setCursors((pages) => [...pages, next]);
            }}
          />
        </>
      ) : null}
    </Page>
  );
}
