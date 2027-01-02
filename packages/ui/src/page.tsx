import type { ReactNode } from "react";
import { cx } from "./cx";

const WIDTHS = { wide: "max-w-content", form: "max-w-form", full: "" } as const;

/** Wraps every screen: the side space, the top and bottom space, and one width. */
export function Page({
  width = "wide",
  children,
}: {
  width?: keyof typeof WIDTHS;
  children: ReactNode;
}) {
  return (
    <div className={cx("mx-auto w-full px-(--page-pad-x) py-(--page-pad-y)", WIDTHS[width])}>
      {children}
    </div>
  );
}

/** The top of every screen: the one title, a back link, a line of help and the buttons. */
export function PageHeader({
  title,
  back,
  description,
  meta,
  actions,
}: {
  title: string;
  back?: ReactNode;
  description?: string;
  /** A line under the title, for a status and a date. */
  meta?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="mb-6 flex flex-wrap items-start justify-between gap-4">
      <div className="min-w-0">
        {back ? <div className="mb-1 text-body-sm text-accent-ink">{back}</div> : null}
        <h1 className="text-heading-lg">{title}</h1>
        {description ? (
          <p className="mt-1 max-w-[72ch] text-body-sm text-muted">{description}</p>
        ) : null}
        {meta ? (
          <div className="mt-2 flex flex-wrap items-center gap-3 text-body-sm text-muted">
            {meta}
          </div>
        ) : null}
      </div>
      {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
    </header>
  );
}

/** A title for a part of a page, or (with `inCard`) for a part of a card. */
export function SectionHeader({
  id,
  title,
  description,
  actions,
  inCard,
}: {
  /** For `aria-labelledby` on the section around it. */
  id?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
  inCard?: boolean;
}) {
  return (
    <div className="mb-3 flex items-start justify-between gap-4">
      <div className="min-w-0">
        <h2 id={id} className={inCard ? "text-heading-sm" : "text-heading-md"}>
          {title}
        </h2>
        {description ? <p className="mt-1 text-body-sm text-muted">{description}</p> : null}
      </div>
      {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
    </div>
  );
}
