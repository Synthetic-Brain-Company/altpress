import { loadResendWebhookSecret, markSubscriberLeft, recordMailEvent } from "@altpress/core";
import { createKeyRing } from "@altpress/crypto";
import { createDb } from "@altpress/db";
import { Hono } from "hono";

/** A call older or newer than this is refused, so a copied call cannot be played again later. */
const TOLERANCE_SECONDS = 5 * 60;
const MAX_BODY_BYTES = 256 * 1024;

function fromBase64(text: string): Uint8Array<ArrayBuffer> | null {
  try {
    const raw = atob(text);
    const bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

/**
 * Checks a Resend webhook call. Resend signs with Svix: the signed text is `id.timestamp.body`,
 * the key is the base64 part of the `whsec_` secret, and the header holds one or more `v1,<base64>`
 * signatures. The body must be the raw text, as it arrived. The compare is done by Web Crypto.
 */
export async function verifyWebhook(
  secret: string,
  headers: { id: string; timestamp: string; signature: string },
  body: string,
  nowMs: number = Date.now(),
): Promise<boolean> {
  if (!secret.startsWith("whsec_")) return false;
  const keyBytes = fromBase64(secret.slice("whsec_".length));
  const seconds = Number(headers.timestamp);
  if (!keyBytes || keyBytes.length === 0 || !Number.isInteger(seconds)) return false;
  if (Math.abs(nowMs / 1000 - seconds) > TOLERANCE_SECONDS) return false;
  const key = await crypto.subtle.importKey(
    "raw",
    keyBytes,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"],
  );
  const signed = new TextEncoder().encode(`${headers.id}.${headers.timestamp}.${body}`);
  for (const part of headers.signature.split(" ")) {
    const [version, value] = part.split(",");
    const signature = value ? fromBase64(value) : null;
    if (
      version === "v1" &&
      signature &&
      (await crypto.subtle.verify("HMAC", key, signature, signed))
    ) {
      return true;
    }
  }
  return false;
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
}

function addresses(value: unknown): string[] {
  const list = Array.isArray(value) ? value : [value];
  return list.filter((item): item is string => typeof item === "string");
}

/** Counts a delivery fact for its issue (D-086). Without the fingerprint key nothing is counted. */
async function countMail(
  env: Env,
  db: ReturnType<typeof createDb>,
  event: Parameters<typeof recordMailEvent>[2],
): Promise<void> {
  if (!env.FINGERPRINT_KEY) return;
  await recordMailEvent(db, env.FINGERPRINT_KEY, event);
}

/**
 * What a signed event means for the list. A hard bounce, a spam complaint and an unsubscribe in
 * Resend each remove the reader. A soft bounce, a delay, an open or a click change nothing.
 * Someone who joins again in Resend is not added back here.
 */
async function applyEvent(env: Env, event: unknown, eventId: string): Promise<void> {
  const { type, data: raw } = asRecord(event);
  const data = asRecord(raw);
  const db = createDb(env.DB);
  if (type === "email.delivered") {
    await countMail(env, db, { eventId, kind: "delivered", broadcastId: data.broadcast_id });
  } else if (type === "email.bounced") {
    if (asRecord(data.bounce).type !== "Permanent") return;
    await countMail(env, db, { eventId, kind: "bounced", broadcastId: data.broadcast_id });
    for (const email of addresses(data.to)) await markSubscriberLeft(db, email, "bounced");
  } else if (type === "email.complained") {
    await countMail(env, db, { eventId, kind: "complained", broadcastId: data.broadcast_id });
    for (const email of addresses(data.to)) await markSubscriberLeft(db, email, "complained");
  } else if (type === "contact.updated" && data.unsubscribed === true) {
    for (const email of addresses(data.email)) await markSubscriberLeft(db, email, "unsubscribed");
  }
}

function problem(code: string, message: string) {
  return { error: { code, message, field: null } };
}

/**
 * `POST /webhooks/resend` (docs/API.md > Webhooks in). Not part of /api/v1 and not for people.
 * The signature is checked before the body is read as JSON.
 */
export function webhookRoutes() {
  const app = new Hono<{ Bindings: Env }>();

  app.post("/webhooks/resend", async (c) => {
    const headers = {
      id: c.req.header("svix-id") ?? "",
      timestamp: c.req.header("svix-timestamp") ?? "",
      signature: c.req.header("svix-signature") ?? "",
    };
    const body = await c.req.text();
    if (body.length > MAX_BODY_BYTES) {
      return c.json(problem("invalid_input", "The call is too large."), 413);
    }
    const secret = c.env.MASTER_KEY
      ? await loadResendWebhookSecret(
          createDb(c.env.DB),
          createKeyRing([{ version: 1, key: c.env.MASTER_KEY }]),
        )
      : null;
    if (!secret) {
      return c.json(problem("not_configured", "The webhook secret is not saved yet."), 503);
    }
    if (!(await verifyWebhook(secret, headers, body))) {
      return c.json(problem("invalid_signature", "The signature does not match."), 401);
    }
    let event: unknown;
    try {
      event = JSON.parse(body);
    } catch {
      return c.json(problem("invalid_input", "The body is not JSON."), 400);
    }
    // A failure here is a 500, so Resend sends the call again. Running it twice does no harm.
    await applyEvent(c.env, event, headers.id);
    return c.json({ ok: true });
  });

  return app;
}
