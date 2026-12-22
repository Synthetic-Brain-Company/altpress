/** Short, plain words for a DNS record, as in the design. Unknown records show Resend's own name. */
export function recordPurpose(purpose: string): string {
  switch (purpose.toUpperCase()) {
    case "DKIM":
      return "DKIM: signs each email";
    case "SPF":
      return "SPF: allows Resend to send";
    case "DMARC":
      return "DMARC: tells inboxes what to do with fakes";
    default:
      return purpose || "Other record";
  }
}

/** Only a record Resend has verified counts as connected. Every other status needs setup. */
export function recordState(status: string): "connected" | "needs_setup" {
  return status === "verified" ? "connected" : "needs_setup";
}

/** The key as the screen shows it: dots, then the last 4 characters when there are any. */
export function maskedKey(lastFour: string): string {
  return `${"•".repeat(20)}${lastFour}`;
}

/** The events the owner picks in Resend, in the order Resend lists them. */
export const WEBHOOK_EVENTS = ["email.bounced", "email.complained", "contact.updated"] as const;

/** Where Resend must send its calls: the site's own address, never a trailing slash. */
export function webhookUrl(origin: string): string {
  return `${origin.replace(/\/+$/, "")}/webhooks/resend`;
}
