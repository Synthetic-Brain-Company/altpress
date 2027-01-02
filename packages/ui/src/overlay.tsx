import { X } from "lucide-react";
import { type ReactNode, useEffect, useRef } from "react";
import { IconButton } from "./button";

/** Escape closes. Focus moves into the panel, and goes back to what opened it. */
function useOverlay(open: boolean, onClose: () => void) {
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement as HTMLElement | null;
    panel.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      opener?.focus?.();
    };
  }, [open, onClose]);
  return panel;
}

type OverlayProps = {
  open: boolean;
  title: string;
  onClose: () => void;
  footer?: ReactNode;
  children?: ReactNode;
};

/** A panel that slides in from the right. The buttons go in `footer`, the main one on the right. */
export function Drawer({ open, title, onClose, footer, children }: OverlayProps) {
  const panel = useOverlay(open, onClose);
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
        className="fixed top-0 right-0 z-(--z-drawer) flex h-full w-full max-w-(--drawer-width) flex-col border-l border-subtle bg-raised shadow-3 outline-none"
      >
        <div className="flex items-center justify-between gap-2 border-b border-subtle px-5 py-3">
          <h2 className="text-heading-sm">{title}</h2>
          <IconButton label="Close" icon={X} onClick={onClose} />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-5">{children}</div>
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
