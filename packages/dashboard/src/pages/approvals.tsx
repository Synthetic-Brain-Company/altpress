import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CircleCheck, Clock, Inbox, Mail, Newspaper, Pencil, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  type Approval,
  ago,
  approvalsApi,
  approveLabel,
  askedBy,
  kindLabel,
  queueSummary,
  shortcutFor,
} from "../lib/approvals";
import { ApiProblem } from "../lib/settings-api";

const HEADING = "text-2xl leading-8 font-semibold tracking-[-0.01em]";
const KEY_HINT =
  "rounded-sm border border-subtle bg-element px-1 font-sans text-xs font-medium text-muted";

function problemText(error: unknown): string {
  return error instanceof ApiProblem
    ? error.message
    : "Something went wrong. Reload the page and try again.";
}

function KindIcon({ kind, size = 14 }: { kind: string; size?: number }) {
  const Icon = kind === "issues.send" ? Mail : Newspaper;
  return <Icon size={size} aria-hidden />;
}

/** The Approvals page: what agents asked to do, waiting for a person. Nothing here has happened yet. */
export function Approvals() {
  const client = useQueryClient();
  const queue = useQuery({ queryKey: ["approvals", "waiting"], queryFn: approvalsApi.waiting });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const decide = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: "approve" | "reject" }) =>
      decision === "approve" ? approvalsApi.approve(id) : approvalsApi.reject(id),
    onSuccess: () => {
      setProblem(null);
      return client.invalidateQueries({ queryKey: ["approvals"] });
    },
    onError: (error) => {
      setProblem(problemText(error));
      // The request may have been decided somewhere else. Show the queue as it is now.
      return client.invalidateQueries({ queryKey: ["approvals"] });
    },
  });

  const items: Approval[] = queue.data?.data ?? [];
  const selected = items.find((item) => item.id === selectedId) ?? items[0] ?? null;

  // The keys read the latest state without adding a new listener on every render.
  const latest = useRef({ items, selected, busy: decide.isPending });
  latest.current = { items, selected, busy: decide.isPending };

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const action = shortcutFor(event);
      const { items: list, selected: current, busy } = latest.current;
      if (!action || !current || busy) return;
      const at = list.findIndex((item) => item.id === current.id);
      if (action === "next" || action === "previous") {
        const next = list[at + (action === "next" ? 1 : -1)];
        if (next) {
          setSelectedId(next.id);
          setProblem(null);
        }
      } else if (action === "approve" || action === "reject") {
        event.preventDefault();
        decide.mutate({ id: current.id, decision: action });
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [decide.mutate]);

  if (queue.isPending) {
    return (
      <div className="px-8 py-6">
        <h1 className={HEADING}>Approvals</h1>
        <p className="mt-6 text-[13px] text-muted">Loading approvals…</p>
      </div>
    );
  }
  if (queue.isError) {
    return (
      <div className="px-8 py-6">
        <h1 className={HEADING}>Approvals</h1>
        <p role="alert" className="mt-6 text-[13px] text-danger-ink">
          {problemText(queue.error)}{" "}
          <button type="button" onClick={() => queue.refetch()} className="underline">
            Try again
          </button>
        </p>
      </div>
    );
  }

  return (
    <div className="px-8 py-6">
      <h1 className={HEADING}>Approvals</h1>
      <p className="mt-1 text-[13px] text-muted">{queueSummary(queue.data.counts.waiting)}</p>

      {!selected ? (
        <div className="mx-auto mt-24 flex max-w-md flex-col items-center text-center">
          <span className="mb-4 inline-flex size-10 items-center justify-center rounded-lg bg-element text-muted">
            <Inbox size={20} strokeWidth={1.5} aria-hidden />
          </span>
          <h2 className="text-base font-semibold">All caught up</h2>
          <p className="mt-1 text-[13px] text-muted">
            When an agent asks to publish or send something, it shows up here first.
          </p>
        </div>
      ) : (
        <div className="mt-5 flex flex-col gap-4 lg:flex-row">
          <nav
            aria-label="Waiting requests"
            className="flex w-full shrink-0 flex-col overflow-hidden rounded-lg border border-subtle bg-raised lg:w-72"
          >
            <ul className="flex-1">
              {items.map((item) => (
                <li key={item.id} className="border-b border-subtle last:border-b-0">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedId(item.id);
                      setProblem(null);
                    }}
                    aria-current={item.id === selected.id ? "true" : undefined}
                    className={`flex w-full gap-2 border-l-2 px-3 py-2.5 text-left text-[13px] ${
                      item.id === selected.id
                        ? "border-accent bg-selected"
                        : "border-transparent hover:bg-hover"
                    }`}
                  >
                    <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded bg-agent-solid text-on-agent">
                      <KindIcon kind={item.kind} size={12} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block overflow-hidden font-medium text-ellipsis whitespace-nowrap">
                        {item.title}
                      </span>
                      <span className="block overflow-hidden text-xs text-ellipsis whitespace-nowrap text-muted">
                        {askedBy(item)} · {ago(item.createdAt)}
                      </span>
                      <span className="block overflow-hidden text-xs text-ellipsis whitespace-nowrap">
                        {kindLabel(item.kind)}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            <p className="hidden border-t border-subtle px-3 py-2 text-xs text-muted lg:block">
              <kbd className={KEY_HINT}>J</kbd> <kbd className={KEY_HINT}>K</kbd> to move ·{" "}
              <kbd className={KEY_HINT}>A</kbd> approve · <kbd className={KEY_HINT}>E</kbd> edit ·{" "}
              <kbd className={KEY_HINT}>R</kbd> reject
            </p>
          </nav>

          <section
            aria-label="Request"
            className="flex min-h-[26rem] min-w-0 flex-1 flex-col rounded-lg border border-subtle bg-raised"
          >
            <div className="flex-1 p-5">
              <div className="flex items-start gap-3">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-agent-solid text-on-agent">
                  <KindIcon kind={selected.kind} size={16} />
                </span>
                <div className="min-w-0 flex-1">
                  <h2 className="text-base font-semibold">{selected.title}</h2>
                  <p className="text-xs text-muted">
                    {askedBy(selected)} asked for this {ago(selected.createdAt)}
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 rounded-full border border-control bg-element px-2 py-0.5 text-xs">
                  <Clock size={11} aria-hidden />
                  Needs approval
                </span>
              </div>

              <div className="mt-4 rounded-md bg-element p-3 text-[13px]">
                <p className="font-medium">If you approve</p>
                <p className="mt-0.5">{selected.willHappen}</p>
              </div>

              {selected.preview ? (
                <div className="mt-4 text-[13px]">
                  <p className="text-xs text-muted">What it says</p>
                  {/* Text from an agent is untrusted. React shows it as text, never as HTML. */}
                  <p className="mt-1 border-l-2 border-agent-solid pl-3 whitespace-pre-wrap">
                    {selected.preview}
                  </p>
                </div>
              ) : null}

              {problem ? (
                <p
                  role="alert"
                  className="mt-4 rounded-md border border-danger-border bg-danger-tint px-2 py-1.5 text-xs text-danger-ink"
                >
                  {problem}
                </p>
              ) : null}
            </div>

            {/* The buttons are in the order Approve, Edit first, Reject for the keyboard and screen
                readers, and drawn Reject, Edit first, Approve as in the design. */}
            <div className="flex flex-row-reverse items-center gap-2 border-t border-subtle p-3">
              <button
                type="button"
                disabled={decide.isPending}
                onClick={() => decide.mutate({ id: selected.id, decision: "approve" })}
                className="flex h-9 items-center gap-1.5 rounded-md bg-accent px-3 text-[13px] font-medium text-on-accent hover:bg-accent-hover disabled:opacity-60"
              >
                <CircleCheck size={14} aria-hidden />
                {decide.isPending ? "Working…" : approveLabel(selected.kind)}
                <kbd className="rounded-sm bg-on-accent/20 px-1 font-sans text-xs">A</kbd>
              </button>
              <button
                type="button"
                disabled
                title="The editor comes soon"
                className="flex h-9 items-center gap-1.5 rounded-md border border-control bg-raised px-3 text-[13px] font-medium text-placeholder"
              >
                <Pencil size={14} aria-hidden />
                Edit first
                <kbd className={KEY_HINT}>E</kbd>
              </button>
              <button
                type="button"
                disabled={decide.isPending}
                onClick={() => decide.mutate({ id: selected.id, decision: "reject" })}
                className="mr-auto flex h-9 items-center gap-1.5 rounded-md border border-control bg-raised px-3 text-[13px] font-medium text-ink hover:bg-hover disabled:opacity-60"
              >
                <X size={14} aria-hidden />
                Reject
                <kbd className={KEY_HINT}>R</kbd>
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
