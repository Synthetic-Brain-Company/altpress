import {
  canSendPreferencesLink,
  findConfirmedSubscriberId,
  loadReadingInsights,
  READING_INSIGHTS_WORDING,
  recordPreferencesLink,
  setReadingInsights,
} from "@altpress/core";
import { createDb } from "@altpress/db";
import { renderTransactional } from "@altpress/email";
import { Hono } from "hono";
import { emailFor } from "./email";
import {
  PREFERENCES_LINK_MINUTES,
  readPreferencesToken,
  signPreferencesToken,
} from "./preferences-token";
import { siteOrigin } from "./reader";
import { gateFetch } from "./resend-gate";
import { siteInfo } from "./site";
import { overSubscribeLimit } from "./subscribe-limit";
import { escapeHtml, page } from "./subscribe-routes";

/** This page only mails a link to readers already on the list. New readers join on the home page. */
const NOT_ON_THE_LIST = `<p>Not on the list yet? <a href="/#subscribe">Use the sign-up box on the home page.</a></p>`;

/**
 * The reader's own choices (D-093): `/preferences` asks for an address and mails a link, and
 * `/preferences/{code}` lets the reader say yes or no to reading insights. A reader is known by
 * the link in their own inbox, as at sign-up, so nothing here needs a password or a cookie.
 *
 * The page for a link only shows the choice. Saving is a button (a POST), so a mail scanner that
 * opens the link changes nothing. The answer to the address form is the same for everyone, so it
 * never tells a stranger who is on the list.
 */
export function preferencesRoutes() {
  const app = new Hono<{ Bindings: Env }>();

  app.get("/preferences", () =>
    page(
      "Your email choices",
      `<p>Enter the address you get our emails at. We will send a link to it. The link works for ${PREFERENCES_LINK_MINUTES} minutes.</p>
<form method="post" action="/preferences">
<p><label>Email address <input type="email" name="email" required autocomplete="email"></label></p>
<p><button type="submit">Send me the link</button></p>
</form>
${NOT_ON_THE_LIST}`,
    ),
  );

  app.post("/preferences", async (c) => {
    if (await overSubscribeLimit(c.req.raw, c.env)) {
      const res = page(
        "Your email choices",
        "<p>Too many tries. Please wait a minute and try again.</p>",
        429,
      );
      res.headers.set("retry-after", "60");
      return res;
    }
    const form = await c.req.formData().catch(() => null);
    const email = form?.get("email");
    // The same answer for every address, so this page tells nobody who is on the list.
    const done = () =>
      page(
        "Check your email",
        `<p>If this address gets our emails, we sent a link to it. It works for ${PREFERENCES_LINK_MINUTES} minutes.</p>
${NOT_ON_THE_LIST}`,
      );
    if (typeof email !== "string" || email.length > 320 || !c.env.FINGERPRINT_KEY) return done();

    const db = createDb(c.env.DB);
    const subscriberId = await findConfirmedSubscriberId(db, email);
    const origin = siteOrigin(c.env.SITE_URL);
    if (!subscriberId || !origin || !(await canSendPreferencesLink(db, subscriberId)))
      return done();

    const token = await signPreferencesToken(c.env.FINGERPRINT_KEY, subscriberId);
    const { siteName } = await siteInfo(c.env);
    try {
      const gate =
        c.env.ENV === "test"
          ? undefined
          : gateFetch(c.executionCtx.exports.ResendGate.getByName("resend"));
      await emailFor(c.env, gate).send({
        to: email.trim().toLowerCase(),
        subject: `Your email choices for ${siteName}`,
        html: await renderTransactional({
          siteName,
          preview: `Your email choices for ${siteName}`,
          heading: "Your email choices",
          paragraphs: [
            `Tap the button to see and change your choices for ${siteName}.`,
            `The link works for ${PREFERENCES_LINK_MINUTES} minutes. If you did not ask for this, ignore this email and nothing will change.`,
          ],
          button: { label: "Open my choices", url: `${origin}/preferences/${token}` },
        }),
        text: `Open this link to see and change your choices for ${siteName}:\n\n${origin}/preferences/${token}\n\nThe link works for ${PREFERENCES_LINK_MINUTES} minutes. If you did not ask for this, ignore this email and nothing will change.`,
        idempotencyKey: `preferences-${token.slice(-16)}`,
      });
      await recordPreferencesLink(db, subscriberId);
    } catch {
      // Not told to the person: an error here would show that the address is on the list.
      console.error("A preferences link could not be sent.");
    }
    return done();
  });

  /** The choice, with the box ticked when the answer is yes. Nothing is saved by looking. */
  app.get("/preferences/:token", async (c) => {
    const who = await check(c.env, c.req.param("token"));
    if (who instanceof Response) return who;
    const { siteName } = await siteInfo(c.env);
    const yes = (await loadReadingInsights(createDb(c.env.DB), [who])).has(who);
    return page(
      "Your email choices",
      `<form method="post" action="/preferences/${encodeURIComponent(c.req.param("token"))}">
<p><label><input type="checkbox" name="readingInsights" value="yes"${yes ? " checked" : ""}> ${escapeHtml(READING_INSIGHTS_WORDING.text(siteName))}</label></p>
<p><button type="submit">Save my choice</button></p>
</form>
<p>To stop all emails, use the unsubscribe link at the bottom of any email.</p>`,
    );
  });

  app.post("/preferences/:token", async (c) => {
    const who = await check(c.env, c.req.param("token"));
    if (who instanceof Response) return who;
    const form = await c.req.formData().catch(() => null);
    const wants = form?.get("readingInsights") === "yes";
    const result = await setReadingInsights(createDb(c.env.DB), who, wants);
    if (result === "not_found") return missing();
    return page(
      "Saved",
      wants
        ? "<p>Thank you. We may see which emails you open and what you read.</p>"
        : "<p>Done. We will not see which emails you open or what you read. You still get every email.</p>",
    );
  });

  return app;
}

function missing() {
  return page(
    "This link does not work",
    "<p>Ask for a new link on the email choices page.</p>",
    404,
  );
}

/** The reader the link is for, or the page that says why it does not work. */
async function check(env: Env, token: string): Promise<string | Response> {
  if (!env.FINGERPRINT_KEY) return missing();
  const who = await readPreferencesToken(env.FINGERPRINT_KEY, token);
  if (who === "expired") {
    return page(
      "This link has expired",
      `<p>Links work for ${PREFERENCES_LINK_MINUTES} minutes. <a href="/preferences">Ask for a new one</a>.</p>`,
      410,
    );
  }
  return who === "invalid" ? missing() : who.subscriberId;
}
