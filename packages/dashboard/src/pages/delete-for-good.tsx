import { Button, InlineError } from "@altpress/ui";
import { useMutation } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import { useState } from "react";
import { ApiProblem } from "../lib/settings-api";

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
      <Button
        size="sm"
        icon={Trash2}
        onClick={() => setConfirming(true)}
        aria-label={`Delete for good: ${name}`}
      >
        Delete for good
      </Button>
    );
  }
  return (
    <section
      aria-label={`Confirm delete for good: ${name}`}
      className="rounded-md border border-danger-border bg-danger-tint p-2"
    >
      <p className="text-caption text-danger-ink">
        Delete this for good? You cannot bring it back.
      </p>
      <div className="mt-2 flex gap-2">
        <Button
          size="sm"
          kind="danger"
          icon={Trash2}
          disabled={run.isPending}
          onClick={() => run.mutate()}
        >
          {run.isPending ? "Deleting…" : "Delete for good"}
        </Button>
        <Button size="sm" onClick={() => setConfirming(false)}>
          Keep it
        </Button>
      </div>
      {run.isError ? (
        <div className="mt-2">
          <InlineError>
            {run.error instanceof ApiProblem
              ? run.error.message
              : "Something went wrong. Reload the page and try again."}
          </InlineError>
        </div>
      ) : null}
    </section>
  );
}
