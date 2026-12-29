import { useMutation } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import { useState } from "react";
import { ApiProblem } from "../lib/settings-api";

const BUTTON =
  "flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-control bg-raised px-3 text-[13px] font-medium text-ink hover:bg-hover disabled:opacity-50";

/**
 * A button on one row of a trash list that deletes that item for good (D-132), after a second
 * press. This cannot be undone, so the question says so and the red action comes first. An item
 * that is already gone counts as deleted. `name` is the title or question, for screen readers.
 */
export function DeleteForGood({
  name,
  remove,
  onRemoved,
  startConfirming = false,
}: {
  name: string;
  remove: () => Promise<unknown>;
  /** Refresh the list. */
  onRemoved: () => void;
  /** Tests start with the question showing. */
  startConfirming?: boolean;
}) {
  const [confirming, setConfirming] = useState(startConfirming);
  const run = useMutation({
    mutationFn: async () => {
      try {
        await remove();
      } catch (problem) {
        // An item that is no longer in the trash is only shown again on the next load.
        if (!(problem instanceof ApiProblem && problem.code === "not_found")) throw problem;
      }
    },
    onSuccess: onRemoved,
  });

  if (!confirming) {
    return (
      <button
        type="button"
        onClick={() => setConfirming(true)}
        aria-label={`Delete for good: ${name}`}
        className={BUTTON}
      >
        <Trash2 size={14} aria-hidden />
        Delete for good
      </button>
    );
  }
  return (
    <section
      aria-label={`Confirm delete for good: ${name}`}
      className="rounded-md border border-danger-border bg-danger-tint p-2"
    >
      <p className="text-xs text-danger-ink">Delete this for good? You cannot bring it back.</p>
      <div className="mt-2 flex gap-2">
        <button
          type="button"
          disabled={run.isPending}
          onClick={() => run.mutate()}
          className="flex h-8 items-center gap-1.5 rounded-md border border-danger-border bg-raised px-3 text-[13px] font-medium text-danger-ink disabled:opacity-70"
        >
          <Trash2 size={14} aria-hidden />
          {run.isPending ? "Deleting…" : "Delete for good"}
        </button>
        <button type="button" onClick={() => setConfirming(false)} className={BUTTON}>
          Keep it
        </button>
      </div>
      {run.isError ? (
        <p role="alert" className="mt-2 text-xs text-danger-ink">
          {run.error instanceof ApiProblem
            ? run.error.message
            : "Something went wrong. Reload the page and try again."}
        </p>
      ) : null}
    </section>
  );
}
