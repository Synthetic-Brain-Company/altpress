import { ArrowDown, Check, ChevronDown, ChevronUp, Sparkles } from "lucide-react";

const NOTE_BUTTON =
  "flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-control bg-raised px-2 text-xs font-medium text-ink hover:bg-hover";

/** The warning before publishing. It says how many parts hold agent text (D-131). */
export function publishWarning(blocks: number): string {
  return blocks === 1
    ? "1 part of this post still has words an agent wrote. Read it before you publish. Accept it if it is fine."
    : `${blocks} parts of this post still have words an agent wrote. Read them before you publish. Accept them if they are fine.`;
}

/** Where the cursor is among the parts that hold agent text (D-135). */
export function positionText(position: number, blocks: number): string {
  return `Part ${position} of ${blocks}`;
}

/**
 * The line over the editor while the post holds agent text (D-126). It says what the teal bar
 * means, with an icon and a word so colour is never the only signal. "Accept" takes the bar off all
 * the agent text at once: the writer read it and it is theirs now (D-127). At the last step before
 * Publish or Schedule the line becomes a warning (D-128) that says how many parts are left (D-131). It never blocks: the writer decides.
 */
export function AgentTextNote({
  onAccept,
  onShowFirst,
  onNext,
  onPrevious,
  blocks,
  position = 0,
  publishing = false,
}: {
  onAccept: () => void;
  /** Selects the first part that holds agent text and scrolls to it (D-133). */
  onShowFirst: () => void;
  /** Move to the next part that holds agent text, and round to the first (D-134). */
  onNext: () => void;
  /** Move to the previous part that holds agent text, and round to the last (D-134). */
  onPrevious: () => void;
  /** How many text blocks hold agent text. The warning says the number. */
  blocks: number;
  /** Which part holds the cursor, 1 for the first, or 0 when the cursor is in none (D-135). */
  position?: number;
  /** True while the writer is at the last step before Publish or Schedule (D-128). */
  publishing?: boolean;
}) {
  return (
    <div
      className={
        publishing
          ? "mt-4 flex items-center gap-3 rounded-md border border-agent-solid bg-agent-tint px-3 py-2"
          : "mt-4 flex items-center gap-3"
      }
    >
      <p
        className={`flex flex-1 items-center gap-1.5 text-xs ${publishing ? "text-ink" : "text-muted"}`}
        role={publishing ? "status" : undefined}
      >
        <Sparkles size={12} aria-hidden className="shrink-0 text-agent-solid" />
        <span className="font-medium text-agent-ink">Agent</span>
        {publishing
          ? publishWarning(blocks)
          : "The teal bar marks words an agent wrote. It goes when you edit those words."}
      </p>
      {publishing ? (
        <button type="button" onClick={onShowFirst} className={NOTE_BUTTON}>
          <ArrowDown size={12} aria-hidden />
          {blocks === 1 ? "Show it" : "Show the first one"}
        </button>
      ) : null}
      {publishing && blocks > 1 ? (
        <>
          <button
            type="button"
            onClick={onPrevious}
            aria-label="Previous part with agent text"
            className={NOTE_BUTTON}
          >
            <ChevronUp size={12} aria-hidden />
            Previous
          </button>
          {position > 0 ? (
            <span aria-live="polite" className="shrink-0 whitespace-nowrap text-xs text-muted">
              {positionText(position, blocks)}
            </span>
          ) : null}
          <button
            type="button"
            onClick={onNext}
            aria-label="Next part with agent text"
            className={NOTE_BUTTON}
          >
            <ChevronDown size={12} aria-hidden />
            Next
          </button>
        </>
      ) : null}
      <button type="button" onClick={onAccept} className={NOTE_BUTTON}>
        <Check size={12} aria-hidden />
        Accept agent text
      </button>
    </div>
  );
}
