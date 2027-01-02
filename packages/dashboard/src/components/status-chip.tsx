import { Pill, type Tone } from "@altpress/ui";
import { CircleCheck, Clock, type LucideIcon, MailX, OctagonAlert, UserMinus } from "lucide-react";
import { type SubscriberStatus, statusLabel } from "../lib/subscribers";

const LOOKS: Record<SubscriberStatus, { icon: LucideIcon; tone: Tone }> = {
  confirmed: { icon: CircleCheck, tone: "success" },
  pending: { icon: Clock, tone: "neutral" },
  unsubscribed: { icon: UserMinus, tone: "neutral" },
  bounced: { icon: MailX, tone: "danger" },
  complained: { icon: OctagonAlert, tone: "danger" },
};

/** Every status has an icon and a word, never colour alone. */
export function StatusChip({ status }: { status: SubscriberStatus }) {
  const { icon, tone } = LOOKS[status];
  return (
    <Pill tone={tone} icon={icon}>
      {statusLabel(status)}
    </Pill>
  );
}
