import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowLeft, CircleCheck, Info, type LucideIcon, TriangleAlert } from "lucide-react";
import { type HealthCard, type HealthState, listHealth } from "../lib/list-health";
import { ApiProblem } from "../lib/settings-api";
import { subscribersApi } from "../lib/subscribers";

const HEADING = "text-2xl leading-8 font-semibold tracking-[-0.01em]";

const BANNERS: Record<"good" | "attention" | "empty", { icon: LucideIcon; style: string }> = {
  good: { icon: CircleCheck, style: "border-success-border bg-success-tint text-success-ink" },
  attention: { icon: TriangleAlert, style: "border-danger-border bg-danger-tint text-danger-ink" },
  empty: { icon: Info, style: "border-subtle bg-element text-ink" },
};

/** A state always has an icon and a word, never colour alone. */
const STATES: Record<HealthState, { icon: LucideIcon; word: string; style: string } | null> = {
  ok: { icon: CircleCheck, word: "Fine", style: "text-success-ink" },
  over: { icon: TriangleAlert, word: "Over the limit", style: "text-danger-ink" },
  none: null,
};

function Card({ card }: { card: HealthCard }) {
  const state = STATES[card.state];
  return (
    <li className="rounded-lg border border-subtle bg-raised p-4">
      <p className="text-xs text-muted">{card.label}</p>
      <p className="mt-1 text-xl font-semibold text-ink">{card.value}</p>
      {card.limit ? <p className="mt-1 text-xs text-muted">{card.limit}</p> : null}
      {state ? (
        <p className={`mt-2 inline-flex items-center gap-1 text-xs font-medium ${state.style}`}>
          <state.icon size={12} aria-hidden />
          {state.word}
        </p>
      ) : null}
      <p className="mt-2 text-xs text-muted">{card.note}</p>
    </li>
  );
}

/** The List health page: is email landing in inboxes? Worked out from the counts by status. */
export function ListHealth() {
  const counts = useQuery({ queryKey: ["subscribers", "count"], queryFn: subscribersApi.count });
  const health = counts.data ? listHealth(counts.data) : null;
  const banner = health ? BANNERS[health.banner.state] : null;

  return (
    <div className="px-8 py-6">
      <Link
        to="/subscribers"
        className="mb-3 inline-flex items-center gap-1.5 text-[13px] text-accent-ink underline"
      >
        <ArrowLeft size={14} aria-hidden />
        Back to subscribers
      </Link>
      <h1 className={HEADING}>List health</h1>
      <p className="mt-1 text-[13px] text-muted">
        Good delivery keeps a free newsletter working. This is whether your email is landing in
        inboxes.
      </p>

      {counts.isPending ? <p className="mt-6 text-[13px] text-muted">Loading the report…</p> : null}
      {counts.isError ? (
        <p role="alert" className="mt-6 text-[13px] text-danger-ink">
          {counts.error instanceof ApiProblem
            ? counts.error.message
            : "Something went wrong. Reload the page and try again."}{" "}
          <button type="button" onClick={() => counts.refetch()} className="underline">
            Try again
          </button>
        </p>
      ) : null}

      {health && banner ? (
        <>
          <div
            role="status"
            className={`mt-5 flex items-start gap-3 rounded-lg border p-4 ${banner.style}`}
          >
            <banner.icon size={18} aria-hidden className="mt-0.5 shrink-0" />
            <div>
              <p className="text-[13px] font-semibold">{health.banner.title}</p>
              <p className="mt-0.5 text-[13px]">{health.banner.text}</p>
            </div>
          </div>

          <ul className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {health.cards.map((card) => (
              <Card key={card.id} card={card} />
            ))}
          </ul>

          <section aria-labelledby="handled-title" className="mt-8">
            <h2 id="handled-title" className="text-base font-semibold">
              Problems AltPress already handled
            </h2>
            {health.handled.length === 0 ? (
              <p className="mt-2 text-[13px] text-muted">Nothing so far.</p>
            ) : (
              <ul className="mt-2 flex list-disc flex-col gap-1 pl-5 text-[13px]">
                {health.handled.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="quiet-title" className="mt-8">
            <h2 id="quiet-title" className="text-base font-semibold">
              Readers who have gone quiet
            </h2>
            <p className="mt-2 max-w-xl text-[13px] text-muted">
              Soon you will be able to send people who have been quiet for 90 days a short "still
              want this?" email, pause them, or leave them. It needs reading insights, which are not
              built yet. Nothing will ever go out until you send it.
            </p>
          </section>
        </>
      ) : null}
    </div>
  );
}
