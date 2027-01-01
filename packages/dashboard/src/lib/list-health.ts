import type { SubscriberCounts } from "./subscribers";

/** The limits Gmail and Yahoo ask bulk senders to stay under, in plain percent. */
export const BOUNCE_LIMIT = 2;
export const SPAM_LIMIT = 0.3;

export type HealthState = "ok" | "over" | "none";

export interface HealthCard {
  id: "bounce" | "spam" | "never" | "quiet";
  label: string;
  value: string;
  /** "Stay under 2%", or null when the card has no limit. */
  limit: string | null;
  note: string;
  /** "none" means there is nothing to judge, so no tick and no warning. */
  state: HealthState;
}

export interface ListHealth {
  banner: { state: "good" | "attention" | "empty"; title: string; text: string };
  cards: HealthCard[];
  /** Problems AltPress already dealt with, in plain words. */
  handled: string[];
}

export function percentText(value: number): string {
  return `${value.toFixed(1)}%`;
}

/**
 * The report for the List health screen (docs/SCREENS.md, screen 15), worked out from the counts
 * by status. Rates use everyone who ever confirmed, because they are the only people who were
 * sent mail. Quiet readers need reading data, which comes with analytics.
 */
export function listHealth(counts: SubscriberCounts): ListHealth {
  const by = counts.byStatus;
  const sent = by.confirmed + by.unsubscribed + by.bounced + by.complained;
  const bounceRate = sent > 0 ? (by.bounced / sent) * 100 : 0;
  const spamRate = sent > 0 ? (by.complained / sent) * 100 : 0;
  const judged = sent > 0;
  const bounceOver = judged && bounceRate > BOUNCE_LIMIT;
  const spamOver = judged && spamRate > SPAM_LIMIT;

  const cards: HealthCard[] = [
    {
      id: "bounce",
      label: "Bounce rate",
      value: percentText(bounceRate),
      limit: `Stay under ${BOUNCE_LIMIT}%`,
      note: "Emails that could not be delivered.",
      state: !judged ? "none" : bounceOver ? "over" : "ok",
    },
    {
      id: "spam",
      label: "Spam reports",
      value: percentText(spamRate),
      limit: `Stay under ${SPAM_LIMIT}%`,
      note: "Readers who marked an email as spam.",
      state: !judged ? "none" : spamOver ? "over" : "ok",
    },
    {
      id: "never",
      label: "Never confirmed",
      value: String(by.pending),
      limit: null,
      note: "People who asked to join but did not click the confirm link.",
      state: "ok",
    },
    {
      id: "quiet",
      label: "Quiet readers",
      value: "Not counted yet",
      limit: null,
      note: "Readers who have not opened or read for 90 days. This needs reading insights, which are not built yet.",
      state: "none",
    },
  ];

  const handled: string[] = [];
  if (by.bounced > 0) {
    const noun = by.bounced === 1 ? "address" : "addresses";
    handled.push(`${by.bounced} ${noun} stopped working. They are paused and get no more email.`);
  }
  if (by.complained > 0) {
    const who = by.complained === 1 ? "person marked an email" : "people marked an email";
    handled.push(`${by.complained} ${who} as spam. They are unsubscribed.`);
  }

  const banner: ListHealth["banner"] = !judged
    ? {
        state: "empty",
        title: "Not enough readers to judge yet",
        text: "Once readers confirm and get an email, this page shows if it lands in inboxes.",
      }
    : bounceOver || spamOver
      ? {
          state: "attention",
          title: "Your list needs attention",
          text: "A rate below is over the limit that Gmail and Yahoo ask senders to stay under. Email may start to land in spam.",
        }
      : {
          state: "good",
          title: "Your list is in good shape",
          text: "Bounces and spam reports are under the limits that Gmail and Yahoo ask for.",
        };
  return { banner, cards, handled };
}
