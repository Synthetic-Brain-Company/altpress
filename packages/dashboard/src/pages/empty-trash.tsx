import { Button, InlineError } from "@altpress/ui";
import { useMutation } from "@tanstack/react-query";
import { Check, Trash2 } from "lucide-react";
import { useState } from "react";
import { ApiProblem } from "../lib/settings-api";

export interface EmptyResult {
  removed: number;
  more: boolean;
}

const NOUNS = { packs: "pack", letters: "letter", posts: "post" } as const;

/** What to tell the writer after the trash was emptied. Says how many, and if one more press is needed. */
export function emptiedMessage(what: keyof typeof NOUNS, result: EmptyResult): string {
  const noun = NOUNS[what];
  if (result.removed === 0) return `There was nothing to delete.`;
  const done = `${result.removed} ${result.removed === 1 ? noun : what} deleted for good.`;
  return result.more ? `${done} Some are still left. Press the button again.` : done;
}

/**
 * Deletes everything in the trash for good (D-129), after a second press. This cannot be undone,
 * so the question says so and the main action is the red one. Only the first 100 go at a time: if
 * more are left, the message says to press again.
 */
export function EmptyTrash({
  what,
  empty,
  onEmptied,
  startConfirming = false,
}: {
  what: keyof typeof NOUNS;
  empty: () => Promise<EmptyResult>;
  /** Refresh the lists. */
  onEmptied: () => void;
  /** Tests start with the question showing. */
  startConfirming?: boolean;
}) {
  const [confirming, setConfirming] = useState(startConfirming);
  const [result, setResult] = useState<EmptyResult | null>(null);
  const run = useMutation({
    mutationFn: empty,
    onSuccess: (done) => {
      setResult(done);
      setConfirming(false);
      onEmptied();
    },
  });

  if (!confirming) {
    return (
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <Button
          size="sm"
          icon={Trash2}
          onClick={() => {
            setResult(null);
            setConfirming(true);
          }}
          aria-label={`Empty the trash: deleted ${what}`}
        >
          Empty the trash
        </Button>
        {result ? (
          <p role="status" className="flex items-center gap-1 text-caption text-muted">
            <Check size={12} aria-hidden />
            {emptiedMessage(what, result)}
          </p>
        ) : null}
      </div>
    );
  }
  return (
    <section
      aria-label="Confirm empty the trash"
      className="mt-2 rounded-md border border-danger-border bg-danger-tint p-3"
    >
      <p className="text-body-sm text-danger-ink">
        Delete all deleted {what} for good? You cannot bring them back.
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
          Keep them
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
