import { type ReactNode, useEffect, useState } from "react";

/** Nothing here yet: what this is, and one button for the next step. */
export function EmptyState({
  icon: Icon,
  title,
  action,
  children,
}: {
  icon: (props: { size?: number }) => ReactNode;
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="mx-auto flex max-w-[48ch] flex-col items-center gap-3 pt-24 text-center">
      <span className="flex size-12 items-center justify-center rounded-full bg-element text-muted">
        <Icon size={20} />
      </span>
      <h2 className="text-heading-sm">{title}</h2>
      <p className="text-body text-muted">{children}</p>
      {action}
    </div>
  );
}

/**
 * Rows shaped like the real content. They show only after `delayMs` (300 by default), so a fast
 * load never flashes them.
 */
export function Skeleton({ rows = 3, delayMs = 300 }: { rows?: number; delayMs?: number }) {
  const [shown, setShown] = useState(delayMs === 0);
  useEffect(() => {
    if (delayMs === 0) return;
    const timer = setTimeout(() => setShown(true), delayMs);
    return () => clearTimeout(timer);
  }, [delayMs]);
  if (!shown) return null;
  return (
    <div aria-hidden="true" className="space-y-2">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="h-(--row-height) animate-pulse rounded-md bg-element" />
      ))}
    </div>
  );
}
