import { useQuery } from "@tanstack/react-query";
import { X } from "lucide-react";
import { type RefObject, useEffect, useRef } from "react";
import { StatusChip } from "../components/status-chip";
import { ApiProblem } from "../lib/settings-api";
import { dayLabel, sourceLabel, subscribersApi, timelineText } from "../lib/subscribers";

const FOCUSABLE =
  'button:not([disabled]), input:not([disabled]), select:not([disabled]), [href], [tabindex]:not([tabindex="-1"])';

function problemText(error: unknown): string {
  return error instanceof ApiProblem
    ? error.message
    : "Something went wrong. Reload the page and try again.";
}

/**
 * The reader profile (docs/SCREENS.md, screen 13): a drawer with one reader's status, how they
 * joined and a timeline of what we keep. Opens and reads are not counted yet, and the drawer says
 * so instead of showing zeros. `id` is the reader to show, or null when the drawer is shut.
 */
export function ReaderDrawer({
  id,
  onClose,
  returnFocus,
}: {
  id: string | null;
  onClose: () => void;
  /** The button that opened the drawer. It gets the focus back on close. */
  returnFocus: RefObject<HTMLElement | null>;
}) {
  const open = id !== null;
  const panel = useRef<HTMLDivElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);

  const reader = useQuery({
    queryKey: ["subscribers", "profile", id],
    queryFn: () => subscribersApi.get(id ?? ""),
    enabled: open,
  });

  useEffect(() => {
    if (open) closeButton.current?.focus();
    else if (wasOpen.current) returnFocus.current?.focus();
    wasOpen.current = open;
  }, [open, returnFocus]);

  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== "Tab" || !panel.current) return;
      const found = Array.from(panel.current.querySelectorAll<HTMLElement>(FOCUSABLE));
      const first = found[0];
      const last = found[found.length - 1];
      if (!first || !last) return;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;
  const item = reader.data;
  return (
    <>
      <div aria-hidden className="fixed inset-0 z-30 bg-black/20" onClick={onClose} />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby="reader-drawer-title"
        className="fixed top-0 right-0 z-40 flex h-full w-full max-w-sm flex-col overflow-y-auto border-l border-subtle bg-raised shadow-lg"
      >
        <div className="flex items-center gap-2 border-b border-subtle px-5 py-3">
          <h2 id="reader-drawer-title" className="flex-1 text-base font-semibold text-ink">
            Reader
          </h2>
          <button
            ref={closeButton}
            type="button"
            aria-label="Close reader panel"
            onClick={onClose}
            className="flex size-8 items-center justify-center rounded-md text-muted hover:bg-hover hover:text-ink"
          >
            <X size={16} aria-hidden />
          </button>
        </div>

        <div className="flex flex-col gap-5 px-5 py-4 text-[13px]">
          {reader.isPending ? <p className="text-muted">Loading this reader…</p> : null}
          {reader.isError ? (
            <p role="alert" className="text-danger-ink">
              {problemText(reader.error)}{" "}
              <button type="button" onClick={() => reader.refetch()} className="underline">
                Try again
              </button>
            </p>
          ) : null}
          {item ? (
            <>
              <div>
                <p className="text-base font-semibold break-all text-ink">{item.email}</p>
                <div className="mt-2">
                  <StatusChip status={item.status} />
                </div>
              </div>

              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
                <dt className="text-muted">Came from</dt>
                <dd>{sourceLabel(item.source)}</dd>
                <dt className="text-muted">Asked to join</dt>
                <dd>{dayLabel(item.joinedAt)}</dd>
                <dt className="text-muted">Confirmed</dt>
                <dd>{item.confirmedAt ? dayLabel(item.confirmedAt) : "Not yet"}</dd>
                <dt className="text-muted">Reading insights</dt>
                <dd>{item.readingInsights ? "Agreed" : "Not agreed"}</dd>
              </dl>

              <p className="rounded-md border border-subtle bg-sunken p-2 text-xs text-muted">
                Emails opened and posts read to the end are not counted yet. They come with reading
                insights, and only for readers who agreed.
              </p>

              <section aria-labelledby="reader-timeline">
                <h3 id="reader-timeline" className="text-[13px] font-semibold text-ink">
                  Timeline
                </h3>
                <ol className="mt-2 flex flex-col gap-2 border-l border-subtle pl-3">
                  {item.timeline.map((event) => (
                    <li key={`${event.kind}-${event.at}`}>
                      <p>{timelineText(event.kind)}</p>
                      <p className="text-xs text-muted">{dayLabel(event.at)}</p>
                    </li>
                  ))}
                </ol>
              </section>
            </>
          ) : null}
        </div>
      </div>
    </>
  );
}
