import {
  type Actor,
  claimInvites,
  claimReminders,
  countRemindable,
  countWaitingInvites,
  INVITES_PER_CALL,
  type Invite,
  type InviteKind,
  loadPostalAddress,
  recordInvites,
  releaseInvite,
  releaseReminder,
} from "@altpress/core";
import { createDb } from "@altpress/db";
import { renderTransactional } from "@altpress/email";
import { emailFor } from "./email";
import { siteOrigin } from "./reader";
import { siteInfo } from "./site";
import { signUnsubscribeToken } from "./unsubscribe-token";

export type InviteBatch =
  | { ok: true; sent: number; failed: number; waiting: number; problem: string | null }
  | { ok: false; code: "unavailable" | "conflict"; message: string };

const NO_SITE = "The site address is not set. Set it, then try again.";
const NO_ADDRESS = "Add your postal address in Settings, Email sending, first.";
const SEND_PROBLEM =
  "We could not send the emails. Check Email sending in settings, then try again.";

/**
 * What must be set before any confirm email goes out, or null when all is set: the site address,
 * a postal address (the same rule as for an issue, D-088) and the fingerprint key (for the stop link).
 */
export async function inviteSetupProblem(
  env: Env,
): Promise<{ code: "unavailable" | "conflict"; message: string } | null> {
  if (!siteOrigin(env.SITE_URL)) return { code: "unavailable", message: NO_SITE };
  if ((await loadPostalAddress(createDb(env.DB))) === "" || !env.FINGERPRINT_KEY) {
    return { code: "conflict", message: NO_ADDRESS };
  }
  return null;
}

/** The words of the one reminder (D-107). The first email has its own words in `sendInviteBatch`. */
function reminderText(siteName: string, link: string, stop: string, postalAddress: string) {
  return `A few days ago we emailed you about the email newsletter of ${siteName}, and we did not hear back. This is the one reminder.\n\nTo get the newsletter, open this link and confirm:\n\n${link}\n\nThe link works for 48 hours. If you do nothing, you will not get the newsletter, and we will not email you again.\n\nDo not want it? Stop here and we will not email you again:\n${stop}\n\n${siteName}\n${postalAddress}`;
}

/**
 * Sends the confirm email to the next people who are waiting (D-103, D-104), and says how it went.
 * With `kind` "reminder" it sends the one reminder to people whose link ended without a click
 * (D-107). The one place that does it: the button's single call and the background run both use it.
 *
 * It sends nothing and claims nobody unless the site address, the postal address and the
 * fingerprint key are all set. At the first failed send it stops, gives the rest back, and
 * reports `problem`. `gate` is the ResendGate fetch (omit it in tests: mail goes to the outbox).
 */
export async function sendInviteBatch(
  env: Env,
  actor: Actor,
  gate: typeof fetch | undefined,
  limit: number = INVITES_PER_CALL,
  kind: InviteKind = "invite",
): Promise<InviteBatch> {
  const db = createDb(env.DB);
  const setup = await inviteSetupProblem(env);
  if (setup) return { ok: false, ...setup };
  const origin = siteOrigin(env.SITE_URL);
  const postalAddress = await loadPostalAddress(db);
  if (!origin || !env.FINGERPRINT_KEY) return { ok: false, code: "unavailable", message: NO_SITE };
  const reminder = kind === "reminder";
  const invites = await (reminder ? claimReminders : claimInvites)(db, actor, new Date(), limit);
  const release = reminder ? releaseReminder : releaseInvite;
  const { siteName } = await siteInfo(env);
  const provider = emailFor(env, gate);

  let sent = 0;
  let problem: string | null = null;
  let rest: Invite[] = invites;
  while (rest.length > 0 && problem === null) {
    const [person, ...others] = rest as [Invite, ...Invite[]];
    rest = others;
    try {
      const stop = `${origin}/unsubscribe/${await signUnsubscribeToken(env.FINGERPRINT_KEY, person.id)}`;
      const link = `${origin}/confirm/${person.token}`;
      await provider.send({
        to: person.email,
        subject: reminder
          ? `Reminder: please confirm your subscription to ${siteName}`
          : `Please confirm your subscription to ${siteName}`,
        html: await renderTransactional({
          siteName,
          preview: reminder
            ? `One reminder about the newsletter of ${siteName}`
            : `Please confirm your subscription to ${siteName}`,
          heading: reminder ? "A reminder to confirm" : "Please confirm your subscription",
          paragraphs: reminder
            ? [
                `A few days ago we emailed you about the email newsletter of ${siteName}, and we did not hear back. This is the one reminder.`,
                "The link works for 48 hours. If you do nothing, you will not get the newsletter, and we will not email you again.",
              ]
            : [
                `${siteName} has a new home for its email newsletter. To keep getting it, confirm below.`,
                "The link works for 48 hours. If you do not want the newsletter, ignore this email and nothing will happen. You will not get it until you confirm.",
              ],
          button: { label: "Confirm my subscription", url: link },
          postalAddress,
          stopUrl: stop,
        }),
        text: reminder
          ? reminderText(siteName, link, stop, postalAddress)
          : `${siteName} has a new home for its email newsletter. To keep getting it, open this link and confirm:\n\n${link}\n\nThe link works for 48 hours. If you do not want the newsletter, ignore this email and nothing will happen. You will not get it until you confirm.\n\nDo not want it? Stop here and we will not email you again:\n${stop}\n\n${siteName}\n${postalAddress}`,
        headers: {
          "List-Unsubscribe": `<${stop}>`,
          "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
        },
        idempotencyKey: `${reminder ? "remind" : "confirm"}-${person.token.slice(0, 16)}`,
      });
      sent += 1;
    } catch {
      // One failure usually means all will fail (no key, bad sender, Resend down). Stop and say so.
      await release(db, person.id);
      problem = SEND_PROBLEM;
    }
  }
  for (const left of rest) await release(db, left.id);
  const failed = invites.length - sent;
  await recordInvites(db, actor, { sent, failed }, kind);
  const left = reminder ? await countRemindable(db, actor) : await countWaitingInvites(db, actor);
  return { ok: true, sent, failed, waiting: left, problem };
}
