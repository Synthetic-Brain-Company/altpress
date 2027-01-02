import type { ReactNode } from "react";
import { cx } from "./cx";

/** A raised box with a thin border and no shadow. Never put a card inside a card. */
export function Card({
  size = "md",
  padding = "normal",
  agent,
  interactive,
  children,
}: {
  size?: "md" | "lg";
  padding?: "normal" | "none";
  /** Adds the teal bar on the left: this card is about an agent. */
  agent?: boolean;
  /** The whole card is a click target. */
  interactive?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      className={cx(
        "rounded-lg border border-subtle bg-raised",
        padding === "normal" && (size === "lg" ? "p-6" : "p-4"),
        agent && "border-l-4 border-l-agent-solid",
        interactive && "transition-shadow hover:border-control hover:shadow-1",
      )}
    >
      {children}
    </div>
  );
}

export function CardHeader({
  title,
  note,
  action,
  id,
  as: Heading = "h3",
}: {
  title: string;
  note?: string;
  action?: ReactNode;
  /** For `aria-labelledby` on the section around the card. */
  id?: string;
  /** The heading level. Use h2 when the card sits straight under the page title. */
  as?: "h2" | "h3";
}) {
  return (
    <div className="mb-3 flex items-start justify-between gap-4">
      <div className="min-w-0">
        <Heading id={id} className="text-heading-sm">
          {title}
        </Heading>
        {note ? <p className="text-body-sm text-muted">{note}</p> : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}
