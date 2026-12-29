import { Check, Sparkles } from "lucide-react";

/**
 * The line over the editor while the post holds agent text (D-126). It says what the teal bar
 * means, with an icon and a word so colour is never the only signal. "Accept" takes the bar off all
 * the agent text at once: the writer read it and it is theirs now (D-127).
 */
export function AgentTextNote({ onAccept }: { onAccept: () => void }) {
  return (
    <div className="mt-4 flex items-center gap-3">
      <p className="flex flex-1 items-center gap-1.5 text-xs text-muted">
        <Sparkles size={12} aria-hidden className="shrink-0 text-agent-solid" />
        <span className="font-medium text-agent-ink">Agent</span>
        The teal bar marks words an agent wrote. It goes when you edit those words.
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
