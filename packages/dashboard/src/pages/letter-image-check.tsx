import { useMutation } from "@tanstack/react-query";
import { CircleAlert, CircleCheck, CircleX, Image, type LucideIcon } from "lucide-react";
import {
  IMAGE_STATUS_WORDS,
  type ImageCheck,
  type ImageStatus,
  imageCheckSummary,
  imageSize,
  imagesByTrouble,
  newsletterWritingApi,
} from "../lib/newsletter-writing";
import { ApiProblem } from "../lib/settings-api";

const BUTTON =
  "flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-control bg-raised px-3 text-[13px] font-medium text-ink hover:bg-hover disabled:opacity-50";

const ICONS: Record<ImageStatus, LucideIcon> = {
  broken: CircleX,
  warning: CircleAlert,
  ok: CircleCheck,
};

/** A missing picture gets the red text. The icon and the word say it too, so colour is never alone. */
function toneOf(status: ImageStatus): string {
  return status === "broken" ? "text-danger-ink" : "text-ink";
}

/** The answer, as a list. Problems come first. */
export function ImageCheckResult({ check }: { check: ImageCheck }) {
  return (
    <div className="mt-2">
      <p role="status" className="text-[13px] text-ink">
        {imageCheckSummary(check)}
      </p>
      {check.images.length > 0 ? (
        <ul className="mt-2 divide-y divide-subtle rounded-md border border-subtle">
          {imagesByTrouble(check.images).map((image, at) => {
            const Icon = ICONS[image.status];
            return (
              <li key={`${image.src}-${at}`} className="px-3 py-2">
                <p
                  className={`flex items-center gap-1.5 text-xs font-medium ${toneOf(image.status)}`}
                >
                  <Icon size={13} aria-hidden className="shrink-0" />
                  {IMAGE_STATUS_WORDS[image.status]}
                  {image.bytes !== null && image.width !== null && image.height !== null ? (
                    <span className="font-normal">
                      {" "}
                      ({imageSize(image.bytes)}, {image.width} by {image.height} pixels)
                    </span>
                  ) : null}
                </p>
                <p className="mt-0.5 break-all text-xs text-ink">{image.src}</p>
                {image.notes.map((note) => (
                  <p key={note} className="mt-0.5 text-xs text-muted">
                    {note}
                  </p>
                ))}
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}

/**
 * "Check the pictures" for the Newsletter agent's letter (D-138). It reads the saved size of each
 * picture, so it is quick and asks no other site. It is advice: it never stops the writer from
 * sending, and nothing is kept, so it can be run again. Only a person can start it.
 */
export function LetterImageCheck({
  letterId,
  initial = null,
}: {
  letterId: string;
  /** Tests start with a result showing. */
  initial?: ImageCheck | null;
}) {
  const run = useMutation({ mutationFn: () => newsletterWritingApi.imageCheck(letterId) });
  const check = run.data ?? initial;
  return (
    <div className="mt-3">
      <button
        type="button"
        disabled={run.isPending}
        onClick={() => run.mutate()}
        className={`${BUTTON} inline-flex`}
      >
        <Image size={14} aria-hidden />
        {run.isPending
          ? "Checking the pictures…"
          : check
            ? "Check the pictures again"
            : "Check the pictures"}
      </button>
      <p className="mt-1 text-xs text-muted">
        This looks for big files, very wide pictures, missing alt text and missing files. It is only
        advice. It does not stop you from sending.
      </p>
      {run.isError ? (
        <p role="alert" className="mt-1 text-xs text-danger-ink">
          {run.error instanceof ApiProblem
            ? run.error.message
            : "Something went wrong. Reload the page and try again."}
        </p>
      ) : null}
      {check ? <ImageCheckResult check={check} /> : null}
    </div>
  );
}
