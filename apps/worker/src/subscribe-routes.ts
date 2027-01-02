import {
  CoreError,
  confirmSubscription,
  loadBotCheck,
  loadPostalAddress,
  READING_INSIGHTS_WORDING,
  releaseSubscriptionRequest,
  requestSubscription,
} from "@altpress/core";
import { createKeyRing } from "@altpress/crypto";
import { createDb } from "@altpress/db";
import { type ResendAdmin, renderTransactional } from "@altpress/email";
import { Hono } from "hono";
import { emailFor } from "./email";
import { PLAIN_TITLE_HEADER } from "./plain-page";
import { siteOrigin } from "./reader";
import { gateFetch } from "./resend-gate";
import { siteInfo } from "./site";
import { overSubscribeLimit } from "./subscribe-limit";
import { syncSubscribers } from "./subscriber-sync";
import { verifyTurnstile } from "./turnstile";
import { signUnsubscribeToken } from "./unsubscribe-token";

const HEADERS = {
  "content-type": "text/html; charset=utf-8",
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
  "content-security-policy":
    "default-src 'none'; style-src 'unsafe-inline'; font-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  "referrer-policy": "no-referrer",
};

export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/**
 * A small page: a title and the words of the page. `plainPageTheme` (plain-page.ts) puts it into
 * the site's theme before it is sent.
 */
export function page(title: string, body: string, status = 200): Response {
  return new Response(body, {
    status,
    headers: { ...HEADERS, [PLAIN_TITLE_HEADER]: encodeURIComponent(title) },
  });
}

/** What the subscribe form sent: a form post from the reader site, or JSON from a script. */
async function readBody(
  request: Request,
): Promise<{ email: unknown; website: unknown; token: unknown } | null> {
  const type = request.headers.get("content-type") ?? "";
  try {
    if (type.includes("application/json")) {
      const body: unknown = await request.json();
      if (!body || typeof body !== "object") return null;
      const { email, website, turnstileToken } = body as Record<string, unknown>;
      return { email, website, token: turnstileToken };
    }
    if (type.includes("application/x-www-form-urlencoded")) {
      const form = await request.formData();
      return {
        email: form.get("email"),
        website: form.get("website"),
        token: form.get("cf-turnstile-response"),
      };
    }
  } catch {
    return null;
  }
  return null;
}

const CHALLENGE_HEADERS = {
  ...HEADERS,
  "content-security-policy":
    "default-src 'none'; script-src https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com; connect-src https://challenges.cloudflare.com; style-src 'unsafe-inline'; font-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
};

/** The step page: a Turnstile check, with the email carried along. Only this page loads Turnstile, so reader pages stay free of scripts. */
function challengePage(email: string, siteKey: string): Response {
  const response = page(
    "One more step",
    `<p>Confirm that you are a person, then press Subscribe.</p>
<form method="post" action="/subscribe">
<input type="hidden" name="email" value="${escapeHtml(email)}">
<div class="cf-turnstile" data-sitekey="${escapeHtml(siteKey)}"></div>
<p><button type="submit">Subscribe</button></p>
</form>
<script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script>`,
  );
  for (const [name, value] of Object.entries(CHALLENGE_HEADERS)) response.headers.set(name, value);
  return response;
}

/**
 * The public reader routes: `POST /subscribe` and `/confirm/{token}` (docs/API.md > Public reader
 * routes). No sign-in. The page for a link click only shows a button, and the button confirms:
 * mail scanners open links on their own, and that must not sign a person up.
 */
export function subscribeRoutes(
  options: {
    turnstileFetch?: typeof fetch;
    /** Tests pass a fake Resend. A real site calls Resend through the ResendGate. */
    resendAdmin?: (apiKey: string) => ResendAdmin;
  } = {},
) {
  const app = new Hono<{ Bindings: Env }>();

  app.post("/subscribe", async (c) => {
    const wantsJson = (c.req.header("accept") ?? "").includes("application/json");
    const reply = (status: number, code: string, message: string, field: string | null = null) =>
      wantsJson
        ? c.json({ error: { code, message, field } }, status as 400)
        : page("Subscribe", `<p>${escapeHtml(message)}</p>`, status);

    if (await overSubscribeLimit(c.req.raw, c.env)) {
      const res = reply(429, "rate_limited", "Too many tries. Please wait a minute and try again.");
      res.headers.set("retry-after", "60");
      return res;
    }
    const body = await readBody(c.req.raw);
    if (!body) {
      return reply(400, "invalid_input", "Send the email address from the sign-up form.");
    }
    // A hidden field that people leave empty and simple bots fill in. They get the same answer.
    const done = () =>
      wantsJson
        ? c.json({ ok: true })
        : page(
            "Check your email",
            "<p>If this address can join, we sent a link to it. Open the link to finish signing up.</p>",
          );
    if (typeof body.website === "string" && body.website !== "") return done();

    // The bot check, when the owner has turned it on. A form post without a token gets the step page.
    const check = c.env.MASTER_KEY
      ? await loadBotCheck(
          createDb(c.env.DB),
          createKeyRing([{ version: 1, key: c.env.MASTER_KEY }]),
        ).catch(() => null)
      : null;
    if (check) {
      const token = typeof body.token === "string" ? body.token : "";
      if (token === "") {
        if (wantsJson) {
          return reply(
            400,
            "bot_check_required",
            "Send the Turnstile token as turnstileToken.",
            "turnstileToken",
          );
        }
        return challengePage(typeof body.email === "string" ? body.email : "", check.siteKey);
      }
      const outcome = await verifyTurnstile(check.secretKey, token, options.turnstileFetch);
      if (outcome === "unavailable") {
        return reply(503, "unavailable", "We could not run the check. Try again in a few minutes.");
      }
      if (outcome === "failed") {
        return reply(
          400,
          "bot_check_failed",
          "The check did not pass. Go back and try again.",
          "turnstileToken",
        );
      }
    }

    let request: Awaited<ReturnType<typeof requestSubscription>>;
    try {
      request = await requestSubscription(createDb(c.env.DB), { email: body.email });
    } catch (problem) {
      if (problem instanceof CoreError && problem.code === "invalid_input") {
        return reply(400, "invalid_input", problem.message, problem.field ?? "email");
      }
      throw problem;
    }
    if (!request.send) return done();

    const origin = siteOrigin(c.env.SITE_URL);
    if (!origin) {
      return reply(503, "unavailable", "Signing up is not open yet. Try again later.");
    }
    const { siteName } = await siteInfo(c.env);
    const link = `${origin}/confirm/${request.send.token}`;
    // The same footer as the confirm email for imported people (D-104): a stop link and the postal
    // address. A part that is not set up is left out, so a missing address never blocks a sign-up.
    const postalAddress = await loadPostalAddress(createDb(c.env.DB));
    const stop = c.env.FINGERPRINT_KEY
      ? `${origin}/unsubscribe/${await signUnsubscribeToken(c.env.FINGERPRINT_KEY, request.send.id)}`
      : null;
    const footer = [
      stop ? `Do not want it? Stop here and we will not email you again:\n${stop}` : "",
      postalAddress ? `${siteName}\n${postalAddress}` : "",
    ].filter((part) => part !== "");
    try {
      const gate =
        c.env.ENV === "test"
          ? undefined
          : gateFetch(c.executionCtx.exports.ResendGate.getByName("resend"));
      await emailFor(c.env, gate).send({
        to: request.send.email,
        subject: `Confirm your subscription to ${siteName}`,
        html: await renderTransactional({
          siteName,
          preview: `Confirm your subscription to ${siteName}`,
          heading: "Confirm your subscription",
          paragraphs: [
            `Tap the button to confirm your subscription to ${siteName}.`,
            "The link works for 48 hours. If you did not ask for this, ignore this email and nothing will happen.",
          ],
          button: { label: "Confirm my subscription", url: link },
          postalAddress: postalAddress ?? undefined,
          stopUrl: stop ?? undefined,
        }),
        text: `Open this link to confirm your subscription to ${siteName}:\n\n${link}\n\nThe link works for 48 hours. If you did not ask for this, ignore this email and nothing will happen.${footer.length > 0 ? `\n\n${footer.join("\n\n")}` : ""}`,
        ...(stop
          ? {
              headers: {
                "List-Unsubscribe": `<${stop}>`,
                "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
              },
            }
          : {}),
        idempotencyKey: `confirm-${request.send.token.slice(0, 16)}`,
      });
    } catch {
      await releaseSubscriptionRequest(createDb(c.env.DB), request.send.email);
      return reply(503, "unavailable", "We could not send the email. Try again in a few minutes.");
    }
    return done();
  });

  app.get("/confirm/:token", async (c) => {
    const token = c.req.param("token");
    const { siteName } = await siteInfo(c.env);
    // The box is never ticked for the reader. It is a separate question, and the answer is free (D-092).
    return page(
      "Confirm your subscription",
      `<form method="post" action="/confirm/${encodeURIComponent(token)}">
<p><label><input type="checkbox" name="readingInsights" value="yes"> ${escapeHtml(READING_INSIGHTS_WORDING.text(siteName))}</label></p>
<p><button type="submit">Confirm my subscription</button></p>
</form>`,
    );
  });

  app.post("/confirm/:token", async (c) => {
    // Only a box that the reader ticked says yes. A call with no form, like a script, says no.
    const form = await c.req.formData().catch(() => null);
    const result = await confirmSubscription(createDb(c.env.DB), c.req.param("token"), new Date(), {
      readingInsights: form?.get("readingInsights") === "yes",
    });
    if (result === "confirmed") {
      if (c.env.ENV === "test") {
        // A test has no execution context, so it waits here and can look at the result.
        await syncSubscribers(c.env, { admin: options.resendAdmin });
      } else {
        // The reader does not wait for Resend. If this fails, the 5-minute clock tries again.
        c.executionCtx.waitUntil(
          syncSubscribers(c.env, {
            fetchFn: gateFetch(c.executionCtx.exports.ResendGate.getByName("resend")),
          }),
        );
      }
      return page("You are subscribed", "<p>Thank you. You will get the next issue by email.</p>");
    }
    if (result === "expired") {
      return page(
        "This link has expired",
        "<p>Links work for 48 hours. Fill in the sign-up form again to get a new one.</p>",
        410,
      );
    }
    return page(
      "This link does not work",
      "<p>It may have been used already. If you are not sure, fill in the sign-up form again.</p>",
      404,
    );
  });

  return app;
}
