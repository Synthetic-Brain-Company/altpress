import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FlaskConical } from "lucide-react";
import { useState } from "react";
import { bannerText, hasSamples, removeQuestion, samplesApi } from "../lib/samples";
import { ApiProblem } from "../lib/settings-api";

const BUTTON =
  "flex h-8 shrink-0 items-center rounded-md border border-control bg-raised px-3 text-[13px] font-medium text-ink hover:bg-hover disabled:opacity-50";

/**
 * The box on Home and Posts that says the site has sample content, with one button to remove it
 * (D-151). It asks for a yes first. It shows for the Owner and Editors only: for anyone else the
 * server answers no, and the box stays out of sight. It is back if samples are there again.
 */
export function SampleBanner() {
  const client = useQueryClient();
  const [asking, setAsking] = useState(false);
  const [removed, setRemoved] = useState(false);
  const summary = useQuery({ queryKey: ["samples"], queryFn: samplesApi.summary, retry: false });
  const remove = useMutation({
    mutationFn: samplesApi.remove,
    onSuccess: async () => {
      setAsking(false);
      setRemoved(true);
      // Posts, counts, labels and pictures all changed.
      await client.invalidateQueries();
    },
  });

  if (removed && !hasSamples(summary.data)) {
    return (
      <p role="status" className="mt-4 text-[13px] text-muted">
        Sample posts removed. Your site is ready for your own writing.
      </p>
    );
  }
  if (!hasSamples(summary.data)) return null;

  return (
    <section
      aria-label="Sample content"
      className="mt-4 rounded-lg border border-subtle bg-raised px-4 py-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="flex items-center gap-2 text-[13px]">
          <FlaskConical size={14} aria-hidden className="shrink-0 text-muted" />
          <span>
            {bannerText(summary.data)}{" "}
            <span className="text-muted">They show how your site looks. Readers see them too.</span>
          </span>
        </p>
        {asking ? null : (
          <button type="button" className={BUTTON} onClick={() => setAsking(true)}>
            Remove them
          </button>
        )}
      </div>
      {asking ? (
        <div className="mt-3 border-t border-subtle pt-3">
          <p className="text-[13px]">{removeQuestion(summary.data)}</p>
          {remove.isError ? (
            <p role="alert" className="mt-2 text-[13px] text-danger-ink">
              {remove.error instanceof ApiProblem
                ? remove.error.message
                : "Something went wrong. Try again."}
            </p>
          ) : null}
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              className={BUTTON}
              disabled={remove.isPending}
              onClick={() => remove.mutate()}
            >
              {remove.isPending ? "Removing…" : "Yes, remove them"}
            </button>
            <button
              type="button"
              className={BUTTON}
              disabled={remove.isPending}
              onClick={() => setAsking(false)}
            >
              Keep them
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
