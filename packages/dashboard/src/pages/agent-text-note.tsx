import { Check, Sparkles } from "lucide-react";

/**
 * The line over the editor while the post holds agent text (D-126). It says what the teal bar
 * means, with an icon and a word so colour is never the only signal. "Accept" takes the bar off all
 * the agent text at once: the writer read it and it is theirs now (D-127). At the last step before
 * Publish or Schedule the line becomes a warning (D-128). It never blocks: the writer decides.
 */
export function AgentTextNote({
  onAccept,
  publishing = false,
}: {
  onAccept: () => void;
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
          ? "This post still has words an agent wrote. Read them before you publish. Accept them if they are fine."
          : "The teal bar marks words an agent wrote. It goes when you edit those words."}
      </p>
      <button
        type="button"
        onClick={onAccept}
        className="flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-control bg-raised px-2 text-xs font-medium text-ink hover:bg-hover"
      >
        <Check size={12} aria-hidden />
        Accept agent text
      </button>
    </div>
  );
}
