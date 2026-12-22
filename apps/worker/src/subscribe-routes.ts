import {
  CoreError,
  confirmSubscription,
  releaseSubscriptionRequest,
  requestSubscription,
} from "@altpress/core";
import { createDb } from "@altpress/db";
import { Hono } from "hono";
import { emailFor } from "./email";
import { siteOrigin } from "./reader";
import { gateFetch } from "./resend-gate";
import { siteInfo } from "./site";

const HEADERS = {
  "content-type": "text/html; charset=utf-8",
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
  "content-security-policy":
    "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  "referrer-policy": "no-referrer",
};

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

function page(title: string, body: string, status = 200): Response {
  return new Response(
    `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${escapeHtml(title)}</title></head>
<body style="font-family: system-ui, sans-serif; max-width: 36rem; margin: 4rem auto; padding: 0 1.25rem; line-height: 1.5">
<h1>${escapeHtml(title)}</h1>
${body}
<p><a href="/">Back to the home page</a></p>
</body>
</html>`,
    { status, headers: HEADERS },
  );
}

/** What the subscribe form sent: a form post from the reader site, or JSON from a script. */
async function readBody(request: Request): Promise<{ email: unknown; website: unknown } | null> {
  const type = request.headers.get("content-type") ?? "";
  try {
    if (type.includes("application/json")) {
      const body: unknown = await request.json();
      if (!body || typeof body !== "object") return null;
      const { email, website } = body as Record<string, unknown>;
      return { email, website };
    }
    if (type.includes("application/x-www-form-urlencoded")) {
      const form = await request.formData();
      return { email: form.get("email"), website: form.get("website") };
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * The public reader routes: `POST /subscribe` and `/confirm/{token}` (docs/API.md > Public reader
 * routes). No sign-in. The page for a link click only shows a button, and the button confirms:
 * mail scanners open links on their own, and that must not sign a person up.
 */
export function subscribeRoutes() {
  const app = new Hono<{ Bindings: Env }>();

  app.post("/subscribe", async (c) => {
    const wantsJson = (c.req.header("accept") ?? "").includes("application/json");
    const reply = (status: number, code: string, message: string, field: string | null = null) =>
      wantsJson
        ? c.json({ error: { code, message, field } }, status as 400)
        : page("Subscribe", `<p>${escapeHtml(message)}</p>`, status);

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
    try {
      const gate =
        c.env.ENV === "test"
          ? undefined
          : gateFetch(c.executionCtx.exports.ResendGate.getByName("resend"));
      await emailFor(c.env, gate).send({
        to: request.send.email,
        subject: `Confirm your subscription to ${siteName}`,
        text: `Open this link to confirm your subscription to ${siteName}:\n\n${link}\n\nThe link works for 48 hours. If you did not ask for this, ignore this email and nothing will happen.`,
        idempotencyKey: `confirm-${request.send.token.slice(0, 16)}`,
      });
    } catch {
      await releaseSubscriptionRequest(createDb(c.env.DB), request.send.email);
      return reply(503, "unavailable", "We could not send the email. Try again in a few minutes.");
    }
    return done();
  });

  app.get("/confirm/:token", (c) => {
    const token = c.req.param("token");
    return page(
      "Confirm your subscription",
      `<form method="post" action="/confirm/${encodeURIComponent(token)}"><button type="submit" style="font: inherit; padding: 0.5rem 1rem">Confirm my subscription</button></form>`,
    );
  });

  app.post("/confirm/:token", async (c) => {
    const result = await confirmSubscription(createDb(c.env.DB), c.req.param("token"));
    if (result === "confirmed") {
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
