import {
  Alert,
  Button,
  Card,
  EmptyState,
  InlineError,
  Kbd,
  Page,
  PageHeader,
  Skeleton,
  StatusPill,
} from "@altpress/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CircleCheck, Inbox, Mail, Newspaper, Pencil, X } from "lucide-react";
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
      <Page>
        <PageHeader title="Approvals" />
        <p role="status" className="sr-only">
          Loading approvals…
        </p>
        <Skeleton rows={4} />
      </Page>
    );
  }
  if (queue.isError) {
    return (
      <Page>
        <PageHeader title="Approvals" />
        <Alert
          kind="danger"
          actions={
            <Button size="sm" onClick={() => queue.refetch()}>
              Try again
            </Button>
          }
        >
          {problemText(queue.error)}
        </Alert>
      </Page>
    );
  }

  return (
    <Page>
      <PageHeader title="Approvals" description={queueSummary(queue.data.counts.waiting)} />

      {!selected ? (
        <EmptyState icon={Inbox} title="All caught up">
          When an agent asks to publish or send something, it shows up here first.
        </EmptyState>
      ) : (
        <div className="flex flex-col gap-4 lg:flex-row">
          <nav aria-label="Waiting requests" className="w-full shrink-0 lg:w-72">
            <Card padding="none">
              <ul>
                {items.map((item) => (
                  <li key={item.id} className="border-b border-subtle last:border-b-0">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedId(item.id);
                        setProblem(null);
                      }}
                      aria-current={item.id === selected.id ? "true" : undefined}
                      className={`flex w-full gap-3 border-l-2 px-4 py-3 text-left text-body-sm ${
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
                        <span className="block overflow-hidden text-caption text-ellipsis whitespace-nowrap text-muted">
                          {askedBy(item)} · {ago(item.createdAt)}
                        </span>
                        <span className="block overflow-hidden text-caption text-ellipsis whitespace-nowrap">
                          {kindLabel(item.kind)}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
              <p className="hidden border-t border-subtle px-4 py-3 text-caption text-muted lg:block">
                <Kbd>J</Kbd> <Kbd>K</Kbd> to move · <Kbd>A</Kbd> approve · <Kbd>E</Kbd> edit ·{" "}
                <Kbd>R</Kbd> reject
              </p>
            </Card>
          </nav>

          <section aria-label="Request" className="min-w-0 flex-1">
            <Card padding="none">
              <div className="min-h-[24rem] p-6">
                <div className="flex items-start gap-3">
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-agent-solid text-on-agent">
                    <KindIcon kind={selected.kind} size={16} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <h2 className="text-heading-sm">{selected.title}</h2>
                    <p className="text-caption text-muted">
                      {askedBy(selected)} asked for this {ago(selected.createdAt)}
                    </p>
                  </div>
                  <StatusPill status="needs-approval" />
                </div>

                <div className="mt-4 rounded-md bg-element p-3 text-body-sm">
                  <p className="font-medium">If you approve</p>
                  <p className="mt-0.5">{selected.willHappen}</p>
                </div>

                {selected.preview ? (
                  <div className="mt-4 text-body-sm">
                    <p className="text-caption text-muted">What it says</p>
                    {/* Text from an agent is untrusted. React shows it as text, never as HTML. */}
                    <p className="mt-1 border-l-2 border-agent-solid pl-3 whitespace-pre-wrap">
                      {selected.preview}
                    </p>
                  </div>
                ) : null}

                {problem ? (
                  <div className="mt-4">
                    <InlineError>{problem}</InlineError>
                  </div>
                ) : null}
              </div>

              {/* The buttons are in the order Approve, Edit first, Reject for the keyboard and screen
                  readers, and drawn Reject, Edit first, Approve as in the design. */}
              <div className="flex flex-row-reverse items-center gap-2 border-t border-subtle p-3">
                <Button
                  kind="primary"
                  icon={CircleCheck}
                  disabled={decide.isPending}
                  onClick={() => decide.mutate({ id: selected.id, decision: "approve" })}
                >
                  {decide.isPending ? "Working…" : approveLabel(selected.kind)}
                  <Kbd onAccent>A</Kbd>
                </Button>
                <Button icon={Pencil} disabled title="The editor comes soon">
                  Edit first
                  <Kbd>E</Kbd>
                </Button>
                <span className="mr-auto">
                  <Button
                    icon={X}
                    disabled={decide.isPending}
                    onClick={() => decide.mutate({ id: selected.id, decision: "reject" })}
                  >
                    Reject
                    <Kbd>R</Kbd>
                  </Button>
                </span>
              </div>
            </Card>
          </section>
        </div>
      )}
    </Page>
  );
}
