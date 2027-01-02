import {
  CircleAlert,
  CircleCheck,
  Info,
  type LucideIcon,
  Sparkles,
  TriangleAlert,
} from "lucide-react";
import type { ReactNode } from "react";

const KINDS = {
  info: { icon: Info, look: "border-accent-ink bg-selected", ink: "text-accent-ink" },
  success: {
    icon: CircleCheck,
    look: "border-success-border bg-success-tint",
    ink: "text-success-ink",
  },
  warning: {
    icon: TriangleAlert,
    look: "border-warning-border bg-warning-tint",
    ink: "text-warning-ink",
  },
  danger: {
    icon: CircleAlert,
    look: "border-danger-border bg-danger-tint",
    ink: "text-danger-ink",
  },
  agent: { icon: Sparkles, look: "border-agent-border bg-agent-tint", ink: "text-agent-ink" },
} satisfies Record<string, { icon: LucideIcon; look: string; ink: string }>;

/** A note above or inside the content. A danger alert is announced at once. */
export function Alert({
  kind = "info",
  role,
  title,
  actions,
  children,
}: {
  kind?: keyof typeof KINDS;
  /** Danger is announced at once by default. Pass `status` for a calm report. */
  role?: "alert" | "status";
  title?: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const { icon: Icon, look, ink } = KINDS[kind];
  return (
    <div
      role={role ?? (kind === "danger" ? "alert" : "status")}
      className={`flex items-start gap-3 rounded-lg border p-3 ${look}`}
    >
      <Icon size={20} aria-hidden className={`mt-0.5 shrink-0 ${ink}`} />
      <div className="min-w-0 flex-1 text-body">
        {title ? <p className="font-semibold">{title}</p> : null}
        <div>{children}</div>
      </div>
      {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
    </div>
  );
}

/** A short error under a field or a button. */
export const InlineError = ({ children }: { children: ReactNode }) => (
  <p role="alert" className="flex items-center gap-1.5 text-body-sm text-danger-ink">
    <CircleAlert size={14} aria-hidden />
    {children}
  </p>
);
