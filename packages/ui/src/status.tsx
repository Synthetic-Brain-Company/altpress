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

const TONES = {
  neutral: "bg-element text-muted",
  agent: "bg-agent-tint text-agent-ink",
  warning: "bg-warning-tint text-warning-ink",
  indigo: "bg-selected text-accent-ink",
  success: "bg-success-tint text-success-ink",
  danger: "bg-danger-tint text-danger-ink",
} as const;

export type Tone = keyof typeof TONES;

/** An icon and a word in a round pill. Never colour alone. */
export function Pill({
  tone,
  icon: Icon,
  spin,
  children,
}: {
  tone: Tone;
  icon: (props: { size?: number; className?: string }) => ReactNode;
  spin?: boolean;
  children: ReactNode;
}) {
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1 rounded-full px-2 text-caption whitespace-nowrap",
        TONES[tone],
      )}
    >
      <Icon size={12} aria-hidden className={spin ? "animate-spin" : undefined} />
      {children}
    </span>
  );
}

/** The one status table of DESIGN.md. A word always looks the same everywhere. */
const STATUSES = {
  draft: { word: "Draft", icon: Pencil, tone: "neutral" },
  "agent-draft": { word: "Agent draft", icon: Sparkles, tone: "agent" },
  "needs-approval": { word: "Needs approval", icon: Clock, tone: "warning" },
  scheduled: { word: "Scheduled", icon: Calendar, tone: "indigo" },
  published: { word: "Published", icon: Check, tone: "success" },
  sending: { word: "Sending", icon: LoaderCircle, tone: "indigo" },
  sent: { word: "Sent", icon: Check, tone: "success" },
  failed: { word: "Failed", icon: TriangleAlert, tone: "danger" },
  unsubscribed: { word: "Unsubscribed", icon: CircleMinus, tone: "neutral" },
} satisfies Record<string, { word: string; icon: LucideIcon; tone: Tone }>;

export type Status = keyof typeof STATUSES;

/** An icon and a word, never colour alone. Pass `children` to change the word, not the look. */
export function StatusPill({ status, children }: { status: Status; children?: ReactNode }) {
  const { word, icon, tone } = STATUSES[status];
  return (
    <Pill tone={tone} icon={icon} spin={status === "sending"}>
      {children ?? word}
    </Pill>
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
