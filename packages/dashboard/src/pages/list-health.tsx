import { Alert, Button, Card, Page, PageHeader, SectionHeader, Skeleton } from "@altpress/ui";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowLeft, CircleCheck, type LucideIcon, TriangleAlert } from "lucide-react";
import { type HealthCard, type HealthState, listHealth } from "../lib/list-health";
import { ApiProblem } from "../lib/settings-api";
import { subscribersApi } from "../lib/subscribers";

const BANNER_KINDS = { good: "success", attention: "danger", empty: "info" } as const;

/** A state always has an icon and a word, never colour alone. */
const STATES: Record<HealthState, { icon: LucideIcon; word: string; style: string } | null> = {
  ok: { icon: CircleCheck, word: "Fine", style: "text-success-ink" },
  over: { icon: TriangleAlert, word: "Over the limit", style: "text-danger-ink" },
  none: null,
};

function HealthTile({ card }: { card: HealthCard }) {
  const state = STATES[card.state];
  return (
    <li>
      <Card>
        <p className="text-body-sm text-muted">{card.label}</p>
        <p className="mt-1 text-heading-md text-ink">{card.value}</p>
        {card.limit ? <p className="mt-1 text-caption text-muted">{card.limit}</p> : null}
        {state ? (
          <p className={`mt-2 inline-flex items-center gap-1 text-caption ${state.style}`}>
            <state.icon size={12} aria-hidden />
            {state.word}
          </p>
        ) : null}
        <p className="mt-2 text-caption text-muted">{card.note}</p>
      </Card>
    </li>
  );
}

/** The List health page: is email landing in inboxes? Worked out from the counts by status. */
export function ListHealth() {
  const counts = useQuery({ queryKey: ["subscribers", "count"], queryFn: subscribersApi.count });
  const health = counts.data ? listHealth(counts.data) : null;

  return (
    <Page width="form">
      <PageHeader
        title="List health"
        back={
          <Link to="/subscribers" className="inline-flex items-center gap-1.5 underline">
            <ArrowLeft size={14} aria-hidden />
            Back to subscribers
          </Link>
        }
        description="Good delivery keeps a free newsletter working. This is whether your email is landing in inboxes."
      />

      {counts.isPending ? <Skeleton rows={3} /> : null}
      {counts.isError ? (
        <Alert
          kind="danger"
          actions={
            <Button size="sm" onClick={() => counts.refetch()}>
              Try again
            </Button>
          }
        >
          {counts.error instanceof ApiProblem
            ? counts.error.message
            : "Something went wrong. Reload the page and try again."}
        </Alert>
      ) : null}

      {health ? (
        <>
          <Alert kind={BANNER_KINDS[health.banner.state]} role="status" title={health.banner.title}>
            {health.banner.text}
          </Alert>

          <ul className="mt-4 grid gap-3 sm:grid-cols-2">
            {health.cards.map((card) => (
              <HealthTile key={card.id} card={card} />
            ))}
          </ul>

          <section className="mt-8">
            <SectionHeader title="Problems AltPress already handled" />
            {health.handled.length === 0 ? (
              <p className="text-body-sm text-muted">Nothing so far.</p>
            ) : (
              <ul className="flex list-disc flex-col gap-1 pl-5 text-body-sm">
                {health.handled.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            )}
          </section>

          <section className="mt-8">
            <SectionHeader title="Readers who have gone quiet" />
            <p className="max-w-xl text-body-sm text-muted">
              Soon you will be able to send people who have been quiet for 90 days a short "still
              want this?" email, pause them, or leave them. It needs reading insights, which are not
              built yet. Nothing will ever go out until you send it.
            </p>
          </section>
        </>
      ) : null}
    </Page>
  );
}
