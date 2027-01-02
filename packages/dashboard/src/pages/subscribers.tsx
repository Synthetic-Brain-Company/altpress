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

const PAGE_BUTTON =
  "flex h-8 items-center rounded-md border border-control bg-raised px-3 text-[13px] font-medium text-ink hover:bg-hover disabled:opacity-50";
const HEADING = "text-2xl leading-8 font-semibold tracking-[-0.01em]";

function problemText(error: unknown): string {
  return error instanceof ApiProblem
    ? error.message
    : "Something went wrong. Reload the page and try again.";
}

function Row({
  item,
  mayErase,
  onOpen,
}: {
  item: SubscriberItem;
  mayErase: boolean;
  onOpen: (id: string, opener: HTMLElement) => void;
}) {
  const [asking, setAsking] = useState(false);
  const queryClient = useQueryClient();
  const erase = useMutation({
    mutationFn: () => subscribersApi.erase(item.id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["subscribers"] }),
  });
  return (
    <>
      <tr className="border-b border-subtle hover:bg-hover">
        <td className="overflow-hidden py-2.5 pr-3 font-medium text-ellipsis whitespace-nowrap">
          <button
            type="button"
            onClick={(event) => onOpen(item.id, event.currentTarget)}
            aria-label={`Open ${item.email}`}
            className="max-w-full overflow-hidden text-left text-ellipsis underline-offset-2 hover:underline"
          >
            {item.email}
          </button>
          {item.readingInsights ? (
            <span className="block text-xs font-normal text-muted">Agreed to reading insights</span>
          ) : null}
        </td>
        <td className="py-2.5 pr-3">
          <StatusChip status={item.status} />
        </td>
        <td className="py-2.5 pr-3 whitespace-nowrap text-muted">{sourceLabel(item.source)}</td>
        <td className="py-2.5 whitespace-nowrap text-muted">
          {item.confirmedAt ? ageLabel(item.confirmedAt) : `Asked ${ageLabel(item.joinedAt)}`}
          {mayErase && !asking ? (
            <button
              type="button"
              onClick={() => {
                erase.reset();
                setAsking(true);
              }}
              className="ml-3 inline-flex items-center gap-1 text-xs text-muted hover:text-ink"
            >
              <Trash2 size={12} aria-hidden />
              Erase
              <span className="sr-only"> {item.email}</span>
            </button>
          ) : null}
        </td>
      </tr>
      {asking ? (
        <tr className="border-b border-subtle">
          <td colSpan={4} className="py-2">
            <div className="rounded-md border border-subtle bg-sunken p-2">
              <p className="text-xs whitespace-normal">{eraseWarning(item.email)}</p>
              <div className="mt-2 flex gap-1">
                <button
                  type="button"
                  disabled={erase.isPending}
                  onClick={() => erase.mutate()}
                  className="flex h-7 items-center rounded-md border border-danger-border bg-danger-tint px-2 text-xs font-medium text-danger-ink disabled:opacity-70"
                >
                  {erase.isPending ? "Erasing…" : "Erase this reader"}
                </button>
                <button
                  type="button"
                  onClick={() => setAsking(false)}
                  className="flex h-7 items-center rounded-md border border-control bg-raised px-2 text-xs"
                >
                  Cancel
                </button>
              </div>
              {erase.isError ? (
                <p role="alert" className="mt-2 text-xs text-danger-ink">
                  {problemText(erase.error)}
                </p>
              ) : null}
            </div>
          </td>
        </tr>
      ) : null}
    </>
  );
}

/** The Subscribers page: a tab for each status with its count, and the readers a page at a time. */
export function Subscribers() {
  const [status, setStatus] = useState<SubscriberStatus>("confirmed");
  // Cursors of the pages already seen. The last one is the page on screen.
  const [cursors, setCursors] = useState<(string | null)[]>([null]);
  // The reader whose profile is open, and the button that opened it (it gets the focus back).
  const [openId, setOpenId] = useState<string | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const cursor = cursors[cursors.length - 1] ?? null;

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

  function choose(next: SubscriberStatus) {
    setStatus(next);
    setCursors([null]);
  }

  const empty = emptyText(status);
  const start = (cursors.length - 1) * SUBSCRIBERS_PAGE_SIZE;

  return (
    <div className="px-8 py-6">
      <div className="flex items-start justify-between gap-4">
        <h1 className={HEADING}>Subscribers</h1>
        <div className="flex gap-2">
          <Link to="/subscribers/health" className={PAGE_BUTTON}>
            <HeartPulse size={14} aria-hidden className="mr-1.5" />
            List health
          </Link>
          {mayErase ? (
            <a href={SUBSCRIBERS_EXPORT_URL} download className={PAGE_BUTTON}>
              <Download size={14} aria-hidden className="mr-1.5" />
              Download list (CSV)
            </a>
          ) : null}
        </div>
      </div>
      <p className="mt-1 text-[13px] text-muted">
        {counts.data
          ? `${counts.data.byStatus.confirmed} confirmed readers. Only readers who clicked the confirm link get your newsletter.`
          : "The people who signed up for your newsletter."}
      </p>

      <nav
        aria-label="Filter by status"
        className="mt-4 flex gap-4 overflow-x-auto border-b border-subtle text-[13px] whitespace-nowrap"
      >
        {SUBSCRIBER_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => choose(tab.id)}
            aria-current={status === tab.id ? "page" : undefined}
            className={`-mb-px flex items-center gap-1.5 border-b-2 pb-2 ${
              status === tab.id
                ? "border-accent font-medium text-ink"
                : "border-transparent text-muted hover:text-ink"
            }`}
          >
            {tab.label}
            <span className="rounded bg-element px-1.5 text-xs text-ink">
              {counts.data ? counts.data.byStatus[tab.id] : "–"}
            </span>
          </button>
        ))}
      </nav>

      {list.isError && !list.data ? (
        <p role="alert" className="mt-6 text-[13px] text-danger-ink">
          {problemText(list.error)}{" "}
          <button type="button" onClick={() => list.refetch()} className="underline">
            Try again
          </button>
        </p>
      ) : null}
      {list.isPending ? <p className="mt-6 text-[13px] text-muted">Loading readers…</p> : null}
      {list.isError && list.data ? (
        <p role="alert" className="mt-3 text-xs text-danger-ink">
          {problemText(list.error)}
        </p>
      ) : null}

      {list.data && list.data.data.length === 0 && cursors.length === 1 ? (
        <div className="mx-auto mt-24 flex max-w-sm flex-col items-center text-center">
          <span className="mb-4 inline-flex size-10 items-center justify-center rounded-lg bg-element text-muted">
            <Users size={20} strokeWidth={1.5} aria-hidden />
          </span>
          <h2 className="text-base font-semibold">{empty.title}</h2>
          <p className="mt-1 text-[13px] text-muted">{empty.text}</p>
        </div>
      ) : null}

      {list.data && list.data.data.length > 0 ? (
        <>
          <div className="relative mt-3 overflow-x-auto">
            <table className="w-full min-w-[40rem] table-fixed text-left text-[13px]">
              <thead>
                <tr className="border-b border-subtle text-xs text-muted">
                  <th scope="col" className="py-2 pr-3 font-medium">
                    Email
                  </th>
                  <th scope="col" className="w-48 py-2 pr-3 font-medium">
                    Status
                  </th>
                  <th scope="col" className="w-36 py-2 pr-3 font-medium">
                    Came from
                  </th>
                  <th scope="col" className="w-40 py-2 font-medium">
                    Joined
                  </th>
                </tr>
              </thead>
              <tbody>
                {list.data.data.map((item) => (
                  <Row
                    key={item.id}
                    item={item}
                    mayErase={mayErase}
                    onOpen={(id, button) => {
                      opener.current = button;
                      setOpenId(id);
                    }}
                  />
                ))}
              </tbody>
            </table>
          </div>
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
      <ReaderDrawer id={openId} onClose={() => setOpenId(null)} returnFocus={opener} />
    </div>
  );
}
