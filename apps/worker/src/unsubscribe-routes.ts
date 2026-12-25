import { stopWaiting } from "@altpress/core";
import { createDb } from "@altpress/db";
import { Hono } from "hono";
import { siteInfo } from "./site";
import { escapeHtml, page } from "./subscribe-routes";
import { readUnsubscribeToken } from "./unsubscribe-token";

const BUTTON = 'style="font: inherit; padding: 0.5rem 1rem"';

function missing() {
  return page(
    "This link does not work",
    "<p>It may be damaged. You will not get the newsletter unless you confirm, so you do not need to do anything.</p>",
    404,
  );
}

/**
 * The "stop" link in the confirm email sent to imported people (D-104). `GET` only shows a button,
 * so a mail scanner that opens the link changes nothing. `POST` does the work. A mail app can
 * also POST to the link on its own (one-click unsubscribe, RFC 8058), and that works the same.
 * Only a person who is still waiting can leave this way: a person who confirmed uses the
 * unsubscribe link in the newsletter, which reaches Resend.
 */
export function unsubscribeRoutes() {
  const app = new Hono<{ Bindings: Env }>();

  app.get("/unsubscribe/:token", async (c) => {
    const who = c.env.FINGERPRINT_KEY
      ? await readUnsubscribeToken(c.env.FINGERPRINT_KEY, c.req.param("token"))
      : null;
    if (!who) return missing();
    const { siteName } = await siteInfo(c.env);
    return page(
      "Stop these emails",
      `<form method="post" action="/unsubscribe/${encodeURIComponent(c.req.param("token"))}">
<p>Press the button and we will never email you about ${escapeHtml(siteName)} again.</p>
<p><button type="submit" ${BUTTON}>Stop these emails</button></p>
</form>`,
    );
  });

  app.post("/unsubscribe/:token", async (c) => {
    const who = c.env.FINGERPRINT_KEY
      ? await readUnsubscribeToken(c.env.FINGERPRINT_KEY, c.req.param("token"))
      : null;
    if (!who) return missing();
    const result = await stopWaiting(createDb(c.env.DB), who);
    if (result === "left") {
      return page("Done", "<p>We will not email you again. Sorry to see you go.</p>");
    }
    return page(
      "You are subscribed",
      "<p>You already confirmed, so you get the newsletter. To stop it, use the unsubscribe link at the bottom of any newsletter.</p>",
    );
  });

  return app;
}
