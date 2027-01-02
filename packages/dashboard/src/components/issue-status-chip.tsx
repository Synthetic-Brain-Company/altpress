import { Pill, type Tone } from "@altpress/ui";
import { Ban, CalendarClock, CircleCheck, CircleX, Loader, type LucideIcon } from "lucide-react";
import { type IssueItem, type IssueStatusView, issueStatusView } from "../lib/issues";

const LOOKS: Record<IssueStatusView["tone"], { icon: LucideIcon; tone: Tone }> = {
  waiting: { icon: CalendarClock, tone: "indigo" },
  working: { icon: Loader, tone: "neutral" },
  good: { icon: CircleCheck, tone: "success" },
  bad: { icon: CircleX, tone: "danger" },
  stopped: { icon: Ban, tone: "neutral" },
};

/** Every status has an icon and a word, never colour alone. */
export function IssueStatusChip({ item }: { item: IssueItem }) {
  const view = issueStatusView(item);
  const { icon, tone } = LOOKS[view.tone];
  return (
    <Pill tone={tone} icon={icon}>
      {view.label}
    </Pill>
  );
}
