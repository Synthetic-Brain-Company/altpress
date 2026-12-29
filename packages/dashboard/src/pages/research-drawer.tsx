import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { ArrowLeft, X } from "lucide-react";
import { type RefObject, useCallback, useEffect, useRef, useState } from "react";
import { packDate, packToNodes, researchApi } from "../lib/research";
import { ApiProblem } from "../lib/settings-api";

const BUTTON =
  "flex h-8 items-center rounded-md border border-control bg-raised px-3 text-[13px] font-medium text-ink hover:bg-hover disabled:opacity-50";
const FOCUSABLE =
  'button:not([disabled]), input:not([disabled]), [href], [tabindex]:not([tabindex="-1"])';

function problemText(error: unknown): string {
  return error instanceof ApiProblem
    ? error.message
    : "Something went wrong. Reload the page and try again.";
}

/**
 * A drawer on the right with the Research packs. The writer opens one and puts its confirmed
 * facts and sources into the post as plain text blocks. `onInsert` gets the blocks, puts them in
 * the text (after the cursor, or at the end) and says where they went. It stays mounted while closed.
 */
export function ResearchDrawer({
  open,
  onClose,
  returnFocus,
  onInsert,
}: {
  open: boolean;
  onClose: () => void;
  /** The button that opened the drawer. It gets the focus back on close. */
  returnFocus: RefObject<HTMLElement | null>;
  /** Puts the blocks in the text and says where they went. */
  onInsert: (nodes: Record<string, unknown>[]) => "cursor" | "end";
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [done, setDone] = useState<"cursor" | "end" | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);

  const list = useInfiniteQuery({
    queryKey: ["research-packs"],
    queryFn: ({ pageParam }) => researchApi.list(pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: open,
  });
  const pack = useQuery({
    queryKey: ["research-pack", openId],
    queryFn: () => researchApi.get(openId ?? ""),
    enabled: open && openId !== null,
  });
  const items = list.data?.pages.flatMap((page) => page.items) ?? [];
  const nodes = pack.data ? packToNodes(pack.data) : [];

  useEffect(() => {
    if (open) closeButton.current?.focus();
    else if (wasOpen.current) returnFocus.current?.focus();
    wasOpen.current = open;
  }, [open, returnFocus]);

  const close = useCallback(() => onClose(), [onClose]);

  // Escape closes. Tab stays inside the drawer.
  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        close();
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
  }, [open, close]);

  if (!open) return null;
  return (
    <>
      <div aria-hidden className="fixed inset-0 z-30 bg-black/20" onClick={close} />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby="research-drawer-title"
        className="fixed top-0 right-0 z-40 flex h-full w-full max-w-sm flex-col overflow-y-auto border-l border-subtle bg-raised shadow-lg"
      >
        <div className="flex items-center gap-2 border-b border-subtle px-5 py-3">
          <h2 id="research-drawer-title" className="flex-1 text-base font-semibold text-ink">
            Research packs
          </h2>
          <button
            ref={closeButton}
            type="button"
            aria-label="Close research packs"
            onClick={close}
            className="flex size-8 items-center justify-center rounded-md text-muted hover:bg-hover hover:text-ink"
          >
            <X size={16} aria-hidden />
          </button>
        </div>

        <div className="flex flex-col gap-3 px-5 py-4">
          {openId === null ? (
            <>
              <p className="text-xs text-muted">
                Pick a pack to put its confirmed facts and sources into this post.
              </p>
              {list.isPending ? <p className="text-[13px] text-muted">Loading packs…</p> : null}
              {list.isError ? (
                <p role="alert" className="text-xs text-danger-ink">
                  {problemText(list.error)}{" "}
                  <button type="button" onClick={() => list.refetch()} className="underline">
                    Try again
                  </button>
                </p>
              ) : null}
              {list.isSuccess && items.length === 0 ? (
                <p className="text-[13px] text-muted">
                  No packs yet. Ask the Research agent a question on the Agents page first.
                </p>
              ) : null}
              {items.length > 0 ? (
                <ul className="divide-y divide-subtle rounded-lg border border-subtle">
                  {items.map((item) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setDone(null);
                          setOpenId(item.id);
                        }}
                        className="block w-full px-3 py-2 text-left hover:bg-hover"
                      >
                        <span className="block text-[13px] font-medium text-ink">
                          {item.question}
                        </span>
                        <span className="block text-xs text-muted">{packDate(item.createdAt)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
              {list.hasNextPage ? (
                <button
                  type="button"
                  disabled={list.isFetchingNextPage}
                  onClick={() => list.fetchNextPage()}
                  className={BUTTON}
                >
                  Show more
                </button>
              ) : null}
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setOpenId(null)}
                className="flex items-center gap-1 self-start text-xs text-muted hover:text-ink"
              >
                <ArrowLeft size={12} aria-hidden />
                All packs
              </button>
              {pack.isPending ? <p className="text-[13px] text-muted">Loading the pack…</p> : null}
              {pack.isError ? (
                <p role="alert" className="text-xs text-danger-ink">
                  {problemText(pack.error)}{" "}
                  <button type="button" onClick={() => pack.refetch()} className="underline">
                    Try again
                  </button>
                </p>
              ) : null}
              {pack.data ? (
                <div className="flex flex-col gap-3">
                  <p className="border-l-4 border-l-agent-solid pl-3 text-[13px] font-medium text-ink">
                    {pack.data.question}
                  </p>
                  <p className="text-xs text-muted">
                    By the Research agent, {packDate(pack.data.createdAt)}. It adds{" "}
                    {pack.data.facts.length} {pack.data.facts.length === 1 ? "fact" : "facts"} and
                    their sources after the paragraph where your cursor is, or at the end if you
                    have not clicked in the text. Claims it could not confirm are left out. Check
                    every claim before you publish.
                  </p>
                  {nodes.length === 0 ? (
                    <p role="status" className="text-[13px] text-muted">
                      This pack has no confirmed fact to add.
                    </p>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setDone(onInsert(nodes));
                      }}
                      className={BUTTON}
                    >
                      Add facts to the post
                    </button>
                  )}
                  {done ? (
                    <p role="status" className="text-xs text-muted">
                      {done === "cursor"
                        ? "Added after the paragraph where your cursor was."
                        : "Added at the end of your text."}
                    </p>
                  ) : null}
                </div>
              ) : null}
            </>
          )}
        </div>
      </div>
    </>
  );
}
