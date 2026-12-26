import {
  type Actor,
  claimInvites,
  countWaitingInvites,
  INVITES_PER_CALL,
  type Invite,
  loadPostalAddress,
  recordInvites,
  releaseInvite,
} from "@altpress/core";
import { createDb } from "@altpress/db";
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

/**
 * Sends the confirm email to the next people who are waiting (D-103, D-104), and says how it went.
 * The one place that does it: the button's single call and the background run both use it.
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
): Promise<InviteBatch> {
  const db = createDb(env.DB);
  const setup = await inviteSetupProblem(env);
  if (setup) return { ok: false, ...setup };
  const origin = siteOrigin(env.SITE_URL);
  const postalAddress = await loadPostalAddress(db);
  if (!origin || !env.FINGERPRINT_KEY) return { ok: false, code: "unavailable", message: NO_SITE };
  const invites = await claimInvites(db, actor, new Date(), limit);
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
      await provider.send({
        to: person.email,
        subject: `Please confirm your subscription to ${siteName}`,
        text: `${siteName} has a new home for its email newsletter. To keep getting it, open this link and confirm:\n\n${origin}/confirm/${person.token}\n\nThe link works for 48 hours. If you do not want the newsletter, ignore this email and nothing will happen. You will not get it until you confirm.\n\nDo not want it? Stop here and we will not email you again:\n${stop}\n\n${siteName}\n${postalAddress}`,
        headers: {
          "List-Unsubscribe": `<${stop}>`,
          "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
        },
        idempotencyKey: `confirm-${person.token.slice(0, 16)}`,
      });
      sent += 1;
    } catch {
      // One failure usually means all will fail (no key, bad sender, Resend down). Stop and say so.
      await releaseInvite(db, person.id);
      problem = SEND_PROBLEM;
    }
  }
  for (const left of rest) await releaseInvite(db, left.id);
  const failed = invites.length - sent;
  await recordInvites(db, actor, { sent, failed });
  return { ok: true, sent, failed, waiting: await countWaitingInvites(db, actor), problem };
}
