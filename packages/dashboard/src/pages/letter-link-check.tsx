import { useMutation } from "@tanstack/react-query";
import {
  CircleAlert,
  CircleCheck,
  CircleHelp,
  CircleMinus,
  CircleX,
  Link2,
  type LucideIcon,
} from "lucide-react";
import {
  LINK_STATUS_WORDS,
  type LinkCheck,
  type LinkStatus,
  linkCheckSummary,
  linksByTrouble,
  newsletterWritingApi,
} from "../lib/newsletter-writing";
import { ApiProblem } from "../lib/settings-api";

const BUTTON =
  "flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-control bg-raised px-3 text-[13px] font-medium text-ink hover:bg-hover disabled:opacity-50";

const ICONS: Record<LinkStatus, LucideIcon> = {
  broken: CircleX,
  unreachable: CircleAlert,
  unsure: CircleHelp,
  skipped: CircleMinus,
  ok: CircleCheck,
};

/** A broken link gets the red text. The icon and the word say it too, so colour is never alone. */
function toneOf(status: LinkStatus): string {
  return status === "broken" ? "text-danger-ink" : "text-ink";
}

/** The answer, as a list. Problems come first. */
export function LinkCheckResult({ check }: { check: LinkCheck }) {
  return (
    <div className="mt-2">
      <p role="status" className="text-[13px] text-ink">
        {linkCheckSummary(check)}
      </p>
      {check.links.length > 0 ? (
        <ul className="mt-2 divide-y divide-subtle rounded-md border border-subtle">
          {linksByTrouble(check.links).map((link) => {
            const Icon = ICONS[link.status];
            return (
              <li key={link.url} className="px-3 py-2">
                <p
                  className={`flex items-center gap-1.5 text-xs font-medium ${toneOf(link.status)}`}
                >
                  <Icon size={13} aria-hidden className="shrink-0" />
                  {LINK_STATUS_WORDS[link.status]}
                  {link.code !== null ? <span className="font-normal"> ({link.code})</span> : null}
                </p>
                <p className="mt-0.5 break-all text-xs text-ink">{link.url}</p>
                <p className="mt-0.5 text-xs text-muted">{link.note}</p>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}

/**
 * "Check the links" for the Newsletter agent's letter (D-137). It looks up the letter's links to
 * its own site and asks other sites whether the page is there. It is advice: it never stops the
 * writer from sending, and nothing is kept, so it can be run again. Only a person can start it.
 */
export function LetterLinkCheck({
  letterId,
  initial = null,
}: {
  letterId: string;
  /** Tests start with a result showing. */
  initial?: LinkCheck | null;
}) {
  const run = useMutation({ mutationFn: () => newsletterWritingApi.linkCheck(letterId) });
  const check = run.data ?? initial;
  return (
    <div className="mt-3">
      <button
        type="button"
        disabled={run.isPending}
        onClick={() => run.mutate()}
        className={`${BUTTON} inline-flex`}
      >
        <Link2 size={14} aria-hidden />
        {run.isPending
          ? "Checking the links…"
          : check
            ? "Check the links again"
            : "Check the links"}
      </button>
      <p className="mt-1 text-xs text-muted">
        This asks each site if the page is there. It is only advice. It does not stop you from
        sending. It can take a minute.
      </p>
      {run.isError ? (
        <p role="alert" className="mt-1 text-xs text-danger-ink">
          {run.error instanceof ApiProblem
            ? run.error.message
            : "Something went wrong. Reload the page and try again."}
        </p>
      ) : null}
      {check ? <LinkCheckResult check={check} /> : null}
    </div>
  );
}
