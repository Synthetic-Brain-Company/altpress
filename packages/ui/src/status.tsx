import {
  Calendar,
  Check,
  CircleMinus,
  Clock,
  LoaderCircle,
  type LucideIcon,
  Pencil,
  Sparkles,
  TriangleAlert,
} from "lucide-react";
import type { ReactNode } from "react";
import { cx } from "./cx";

const NEUTRAL = "bg-element text-muted";
const AGENT = "bg-agent-tint text-agent-ink";
const WARNING = "bg-warning-tint text-warning-ink";
const INDIGO = "bg-selected text-accent-ink";
const SUCCESS = "bg-success-tint text-success-ink";
const DANGER = "bg-danger-tint text-danger-ink";

/** The one status table of DESIGN.md. A word always looks the same everywhere. */
const STATUSES = {
  draft: { word: "Draft", icon: Pencil, look: NEUTRAL },
  "agent-draft": { word: "Agent draft", icon: Sparkles, look: AGENT },
  "needs-approval": { word: "Needs approval", icon: Clock, look: WARNING },
  scheduled: { word: "Scheduled", icon: Calendar, look: INDIGO },
  published: { word: "Published", icon: Check, look: SUCCESS },
  sending: { word: "Sending", icon: LoaderCircle, look: INDIGO },
  sent: { word: "Sent", icon: Check, look: SUCCESS },
  failed: { word: "Failed", icon: TriangleAlert, look: DANGER },
  unsubscribed: { word: "Unsubscribed", icon: CircleMinus, look: NEUTRAL },
} satisfies Record<string, { word: string; icon: LucideIcon; look: string }>;

export type Status = keyof typeof STATUSES;

/** An icon and a word, never colour alone. Pass `children` to change the word, not the look. */
export function StatusPill({ status, children }: { status: Status; children?: ReactNode }) {
  const { word, icon: Icon, look } = STATUSES[status];
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1 rounded-full px-2 text-caption whitespace-nowrap",
        look,
      )}
    >
      <Icon size={12} aria-hidden className={status === "sending" ? "animate-spin" : undefined} />
      {children ?? word}
    </span>
  );
}

/** A label on a post or a reader. Never a status colour, so it is not mistaken for a status. */
export const Tag = ({ children }: { children: ReactNode }) => (
  <span className="inline-flex items-center rounded-sm bg-element px-2 text-body-sm text-ink">
    {children}
  </span>
);

const BADGES = {
  neutral: "bg-element text-muted",
  agent: "bg-agent-solid text-on-agent",
  danger: "bg-danger-solid text-on-danger",
} as const;

/** A small number in the menu or in a tab. Teal for approvals, red only for failures. */
export const CountBadge = ({
  kind = "neutral",
  children,
}: {
  kind?: keyof typeof BADGES;
  children: ReactNode;
}) => (
  <span className={cx("rounded-full px-2 text-caption tabular-nums", BADGES[kind])}>
    {children}
  </span>
);
