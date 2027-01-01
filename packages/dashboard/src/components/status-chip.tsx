import { CircleCheck, Clock, type LucideIcon, MailX, OctagonAlert, UserMinus } from "lucide-react";
import { type SubscriberStatus, statusLabel } from "../lib/subscribers";

const ICONS: Record<SubscriberStatus, { icon: LucideIcon; style: string }> = {
  confirmed: { icon: CircleCheck, style: "border-success-border bg-success-tint text-success-ink" },
  pending: { icon: Clock, style: "border-subtle bg-element text-ink" },
  unsubscribed: { icon: UserMinus, style: "border-subtle bg-element text-ink" },
  bounced: { icon: MailX, style: "border-danger-border bg-danger-tint text-danger-ink" },
  complained: { icon: OctagonAlert, style: "border-danger-border bg-danger-tint text-danger-ink" },
};

/** Every status has an icon and a word, never colour alone. */
export function StatusChip({ status }: { status: SubscriberStatus }) {
  const { icon: Icon, style } = ICONS[status];
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs ${style}`}
    >
      <Icon size={11} aria-hidden />
      {statusLabel(status)}
    </span>
  );
}
