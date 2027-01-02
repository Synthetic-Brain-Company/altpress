import { X } from "lucide-react";
import { type ReactNode, useEffect, useRef } from "react";
import { IconButton } from "./button";
import { cx } from "./cx";

const FOCUSABLE =
  'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [href], [tabindex]:not([tabindex="-1"])';

/**
 * Escape closes. The Tab key stays inside the panel. Focus moves into the panel, and goes back to
 * what opened it. `onClose` is read through a ref, so a new function on each render does not move
 * the focus.
 */
function useOverlay(open: boolean, onClose: () => void) {
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement as HTMLElement | null;
    panel.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        close.current();
        return;
      }
      if (event.key !== "Tab" || !panel.current) return;
      const found = Array.from(panel.current.querySelectorAll<HTMLElement>(FOCUSABLE));
      const first = found[0];
      const last = found[found.length - 1];
      if (!first || !last) {
        event.preventDefault();
        return;
      }
      const active = document.activeElement;
      if (event.shiftKey && (active === first || active === panel.current)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      opener?.focus?.();
    };
  }, [open]);
  return panel;
}

type OverlayProps = {
  open: boolean;
  title: string;
  onClose: () => void;
  footer?: ReactNode;
  children?: ReactNode;
};

/**
 * A panel that slides in from the right, or from the left with `side="left"`. The buttons go in
 * `footer`, the main one on the right. `closeLabel` names the close button for screen readers.
 *
 * `pinned` is the editor's side panel: it sits beside the page from 1024 px with no scrim and no
 * focus trap, covers the page under the top bar on a phone, and stays in the page while shut so
 * what it holds is kept. `header` takes the place of the title, for tabs.
 */
export function Drawer({
  open,
  title,
  onClose,
  footer,
  children,
  side = "right",
  closeLabel = "Close",
  pinned,
  header,
  flush,
}: OverlayProps & {
  side?: "left" | "right";
  closeLabel?: string;
  pinned?: boolean;
  header?: ReactNode;
  /** No padding around the content, for a menu that fills the panel. */
  flush?: boolean;
}) {
  const panel = useOverlay(open && !pinned, onClose);
  const top = (
    <div
      className={cx(
        "flex items-center justify-between gap-2 border-b border-subtle px-5",
        header ? "pt-2" : "py-3",
      )}
    >
      {header ? (
        <div className="min-w-0 flex-1">{header}</div>
      ) : (
        <h2 className="text-heading-sm">{title}</h2>
      )}
      <IconButton label={closeLabel} icon={X} onClick={onClose} />
    </div>
  );
  if (pinned) {
    return (
      <aside
        aria-label={title}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
            onClose();
          }
        }}
        className={cx(
          open ? "flex" : "hidden",
          "fixed inset-x-0 top-(--topbar-height) bottom-0 z-(--z-scrim) flex-col border-l border-subtle bg-raised lg:static lg:inset-auto lg:z-auto lg:h-full lg:w-(--drawer-width) lg:shrink-0",
        )}
      >
        {top}
        <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
        {footer ? (
          <div className="flex justify-end gap-2 border-t border-subtle px-5 py-3">{footer}</div>
        ) : null}
      </aside>
    );
  }
  if (!open) return null;
  return (
    <>
      <div aria-hidden className="fixed inset-0 z-(--z-scrim) bg-scrim" onClick={onClose} />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className={cx(
          "fixed top-0 z-(--z-drawer) flex h-full w-full max-w-(--drawer-width) flex-col border-subtle bg-raised shadow-3 outline-none",
          side === "left" ? "left-0 border-r" : "right-0 border-l",
        )}
      >
        {top}
        <div className={cx("min-h-0 flex-1 overflow-y-auto", !flush && "p-5")}>{children}</div>
        {footer ? (
          <div className="flex justify-end gap-2 border-t border-subtle px-5 py-3">{footer}</div>
        ) : null}
      </div>
    </>
  );
}

/** A centred box for a confirm step. */
export function Dialog({ open, title, onClose, footer, children }: OverlayProps) {
  const panel = useOverlay(open, onClose);
  if (!open) return null;
  return (
    <>
      <div aria-hidden className="fixed inset-0 z-(--z-scrim) bg-scrim" onClick={onClose} />
      <div className="pointer-events-none fixed inset-0 z-(--z-dialog) flex items-center justify-center p-4">
        <div
          ref={panel}
          role="dialog"
          aria-modal="true"
          aria-label={title}
          tabIndex={-1}
          className="pointer-events-auto w-full max-w-(--dialog-width) rounded-xl border border-subtle bg-raised p-6 shadow-3 outline-none"
        >
          <h2 className="mb-3 text-heading-sm">{title}</h2>
          <div className="text-body">{children}</div>
          {footer ? <div className="mt-5 flex justify-end gap-2">{footer}</div> : null}
        </div>
      </div>
    </>
  );
}
