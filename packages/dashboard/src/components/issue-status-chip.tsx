import { Ban, CalendarClock, CircleCheck, CircleX, Loader, type LucideIcon } from "lucide-react";
import { type IssueItem, type IssueStatusView, issueStatusView } from "../lib/issues";

const TONES: Record<IssueStatusView["tone"], { icon: LucideIcon; style: string }> = {
  waiting: { icon: CalendarClock, style: "border-subtle bg-selected text-accent-ink" },
  working: { icon: Loader, style: "border-subtle bg-element text-ink" },
  good: { icon: CircleCheck, style: "border-success-border bg-success-tint text-success-ink" },
  bad: { icon: CircleX, style: "border-danger-border bg-danger-tint text-danger-ink" },
  stopped: { icon: Ban, style: "border-subtle bg-element text-ink" },
};

/** Every status has an icon and a word, never colour alone. */
export function IssueStatusChip({ item }: { item: IssueItem }) {
  const view = issueStatusView(item);
  const { icon: Icon, style } = TONES[view.tone];
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs ${style}`}
    >
      <Icon size={11} aria-hidden />
      {view.label}
    </span>
  );
}
