import {
  claimInvites,
  countWaitingInvites,
  type Invite,
  loadPostalAddress,
  recordInvites,
  releaseInvite,
} from "@altpress/core";
import { createDb } from "@altpress/db";
import { Hono } from "hono";
import { emailFor } from "./email";
import { type OwnerEnvironment, ownerGuard } from "./owner-guard";
import { siteOrigin } from "./reader";
import { gateFetch } from "./resend-gate";
import { siteInfo } from "./site";
import { signUnsubscribeToken } from "./unsubscribe-token";

function error(code: string, message: string) {
  return { error: { code, message, field: null } };
}

/**
 * The confirm email for people who were imported (D-103). Owner only, with a session. A key is
 * refused. packages/core checks the role again and has the last word.
 *
 * - `GET /` says how many people are waiting for it.
 * - `POST /` sends it to the next few of them (10) and says how many went, how many failed and how
 *   many are still waiting. The dashboard calls it again until nobody is waiting. A retry is safe:
 *   a person who has a link that works is not sent another.
 */
export function invitesRoutes() {
  const app = new Hono<OwnerEnvironment>();
  app.use(
    "*",
    ownerGuard({
      signIn: "Sign in to send confirmation emails.",
      denied: "Only the owner can send confirmation emails.",
    }),
  );
  app.use("*", async (c, next) => {
    await next();
    c.header("cache-control", "no-store");
  });

  app.get("/", async (c) => {
    const waiting = await countWaitingInvites(createDb(c.env.DB), c.get("actor"));
    return c.json({ data: { waiting } });
  });

  app.post("/", async (c) => {
    const db = createDb(c.env.DB);
    const actor = c.get("actor");
    const origin = siteOrigin(c.env.SITE_URL);
    if (!origin) {
      return c.json(
        error("unavailable", "The site address is not set. Set it, then try again."),
        503,
      );
    }
    // The same rule as for an issue (D-088): no address, no email to many people.
    const postalAddress = await loadPostalAddress(db);
    if (postalAddress === "" || !c.env.FINGERPRINT_KEY) {
      return c.json(
        error("conflict", "Add your postal address in Settings, Email sending, first."),
        409,
      );
    }
    const invites = await claimInvites(db, actor);
    const { siteName } = await siteInfo(c.env);
    const provider = emailFor(
      c.env,
      c.env.ENV === "test"
        ? undefined
        : gateFetch(c.executionCtx.exports.ResendGate.getByName("resend")),
    );

    let sent = 0;
    let problem: string | null = null;
    let rest: Invite[] = invites;
    while (rest.length > 0 && problem === null) {
      const [person, ...others] = rest as [Invite, ...Invite[]];
      rest = others;
      try {
        const stop = `${origin}/unsubscribe/${await signUnsubscribeToken(c.env.FINGERPRINT_KEY, person.id)}`;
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
        problem = "We could not send the emails. Check Email sending in settings, then try again.";
      }
    }
    for (const left of rest) await releaseInvite(db, left.id);
    const failed = invites.length - sent;
    await recordInvites(db, actor, { sent, failed });
    const waiting = await countWaitingInvites(db, actor);
    return c.json({ data: { sent, failed, waiting, problem } });
  });

  return app;
}
