import {
  Alert,
  Button,
  buttonClass,
  type Column,
  DataTable,
  Dialog,
  EmptyState,
  InlineError,
  Page,
  PageHeader,
  Pager,
  Skeleton,
  Tabs,
} from "@altpress/ui";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Download, HeartPulse, Trash2, Users } from "lucide-react";
import { useRef, useState } from "react";
import { StatusChip } from "../components/status-chip";
import { authClient } from "../lib/auth-client";
import { rangeLabel } from "../lib/posts";
import { ApiProblem } from "../lib/settings-api";
import {
  ageLabel,
  canEraseSubscribers,
  emptyText,
  eraseWarning,
  SUBSCRIBER_TABS,
  SUBSCRIBERS_EXPORT_URL,
  SUBSCRIBERS_PAGE_SIZE,
  type SubscriberItem,
  type SubscriberStatus,
  sourceLabel,
  subscribersApi,
} from "../lib/subscribers";
import { ReaderDrawer } from "./reader-drawer";

function problemText(error: unknown): string {
  return error instanceof ApiProblem
    ? error.message
    : "Something went wrong. Reload the page and try again.";
}

/** The Subscribers page: a tab for each status with its count, and the readers a page at a time. */
export function Subscribers() {
  const [status, setStatus] = useState<SubscriberStatus>("confirmed");
  // Cursors of the pages already seen. The last one is the page on screen.
  const [cursors, setCursors] = useState<(string | null)[]>([null]);
  // The reader whose profile is open, and the button that opened it (it gets the focus back).
  const [openId, setOpenId] = useState<string | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  // The reader the writer is about to erase. Erasing cannot be undone, so it asks first.
  const [erasing, setErasing] = useState<SubscriberItem | null>(null);
  const cursor = cursors[cursors.length - 1] ?? null;
  const queryClient = useQueryClient();

  const session = useQuery({
    queryKey: ["session"],
    queryFn: async () => (await authClient().getSession()).data,
  });
  const mayErase = canEraseSubscribers(
    (session.data?.user as { role?: unknown } | undefined)?.role,
  );

  const counts = useQuery({ queryKey: ["subscribers", "count"], queryFn: subscribersApi.count });
  const list = useQuery({
    queryKey: ["subscribers", "list", status, cursor],
    queryFn: () => subscribersApi.list(status, cursor),
    placeholderData: keepPreviousData,
  });
  const erase = useMutation({
    mutationFn: (id: string) => subscribersApi.erase(id),
    onSuccess: async () => {
      setErasing(null);
      await queryClient.invalidateQueries({ queryKey: ["subscribers"] });
    },
  });

  function choose(next: SubscriberStatus) {
    setStatus(next);
    setCursors([null]);
  }

  const empty = emptyText(status);
  const start = (cursors.length - 1) * SUBSCRIBERS_PAGE_SIZE;

  const columns: Column<SubscriberItem>[] = [
    {
      key: "email",
      header: "Email",
      wrap: true,
      cell: (item) => (
        <>
          <button
            type="button"
            onClick={(event) => {
              opener.current = event.currentTarget;
              setOpenId(item.id);
            }}
            aria-label={`Open ${item.email}`}
            className="block max-w-full truncate text-left font-medium underline-offset-2 hover:underline"
          >
            {item.email}
          </button>
          {item.readingInsights ? (
            <span className="block text-caption font-normal text-muted">
              Agreed to reading insights
            </span>
          ) : null}
        </>
      ),
    },
    {
      key: "status",
      header: "Status",
      width: "w-48",
      cell: (item) => <StatusChip status={item.status} />,
    },
    {
      key: "source",
      header: "Came from",
      width: "w-36",
      cell: (item) => <span className="text-muted">{sourceLabel(item.source)}</span>,
    },
    {
      key: "joined",
      header: "Joined",
      width: "w-40",
      wrap: true,
      cell: (item) => (
        <span className="whitespace-nowrap text-muted">
          {item.confirmedAt ? ageLabel(item.confirmedAt) : `Asked ${ageLabel(item.joinedAt)}`}
          {mayErase ? (
            <button
              type="button"
              onClick={() => {
                erase.reset();
                setErasing(item);
              }}
              className="ml-3 inline-flex items-center gap-1 text-caption text-muted hover:text-ink"
            >
              <Trash2 size={12} aria-hidden />
              Erase
              <span className="sr-only"> {item.email}</span>
            </button>
          ) : null}
        </span>
      ),
    },
  ];

  return (
    <Page>
      <PageHeader
        title="Subscribers"
        description={
          counts.data
            ? `${counts.data.byStatus.confirmed} confirmed readers. Only readers who clicked the confirm link get your newsletter.`
            : "The people who signed up for your newsletter."
        }
        actions={
          <>
            <Link to="/subscribers/health" className={buttonClass({ size: "sm" })}>
              <HeartPulse size={16} aria-hidden />
              List health
            </Link>
            {mayErase ? (
              <a href={SUBSCRIBERS_EXPORT_URL} download className={buttonClass({ size: "sm" })}>
                <Download size={16} aria-hidden />
                Download list (CSV)
              </a>
            ) : null}
          </>
        }
      />

      <div className="overflow-x-auto">
        <Tabs
          label="Filter by status"
          tabs={SUBSCRIBER_TABS.map((tab) => ({
            id: tab.id,
            label: tab.label,
            count: counts.data ? counts.data.byStatus[tab.id] : undefined,
          }))}
          value={status}
          onChange={(id) => choose(id as SubscriberStatus)}
        />
      </div>

      <div className="mt-4">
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
          <EmptyState icon={Users} title={empty.title}>
            {empty.text}
          </EmptyState>
        ) : null}

        {list.data && list.data.data.length > 0 ? (
          <>
            <DataTable
              label="Readers"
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
      </div>

      <Dialog
        open={erasing !== null}
        title="Erase this reader"
        onClose={() => setErasing(null)}
        footer={
          <>
            <Button onClick={() => setErasing(null)}>Cancel</Button>
            <Button
              kind="danger"
              busy={erase.isPending}
              onClick={() => erasing && erase.mutate(erasing.id)}
            >
              {erase.isPending ? "Erasing…" : "Erase this reader"}
            </Button>
          </>
        }
      >
        <p>{erasing ? eraseWarning(erasing.email) : null}</p>
        {erase.isError ? (
          <div className="mt-3">
            <InlineError>{problemText(erase.error)}</InlineError>
          </div>
        ) : null}
      </Dialog>

      <ReaderDrawer id={openId} onClose={() => setOpenId(null)} returnFocus={opener} />
    </Page>
  );
}
