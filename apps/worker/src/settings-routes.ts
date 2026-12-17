import { type Auth, actorFromSession, createAuth } from "@altpress/auth";
import {
  type Actor,
  CoreError,
  DESIGN_ACCENTS,
  DESIGN_HEADINGS,
  DESIGN_THEMES,
  getEmailSettings,
  getSiteDesign,
  RESEND_KEY_SECRET,
  saveEmailSettings,
  saveResendKey,
  saveSiteDesign,
  useSecret,
} from "@altpress/core";
import { createKeyRing } from "@altpress/crypto";
import { createDb } from "@altpress/db";
import { createResendAdmin, EmailError, type ResendAdmin } from "@altpress/email";
import { type Context, Hono } from "hono";
import { z } from "zod";
import { emailFor } from "./email";
import { gateFetch } from "./resend-gate";

type Environment = { Bindings: Env; Variables: { actor: Actor } };
type AppContext = Context<Environment>;

export interface SettingsRouteOptions {
  /** Tests pass a fake. A real site goes through the ResendGate Durable Object. */
  resendFetch?: (c: AppContext) => typeof fetch;
}

function error(code: string, message: string, field: string | null = null) {
  return { error: { code, message, field } };
}

const ID_PATTERN = /^[A-Za-z0-9_-]{1,100}$/;

const emailChange = z
  .object({
    fromName: z.string().max(200).optional(),
    fromAddress: z.string().max(300).optional(),
    segmentId: z.string().regex(ID_PATTERN, "Choose a segment from the list.").optional(),
  })
  .strict();
const designChange = z
  .object({
    theme: z.enum(DESIGN_THEMES).optional(),
    accent: z.enum(DESIGN_ACCENTS).optional(),
    headings: z.enum(DESIGN_HEADINGS).optional(),
    tagline: z.string().max(500).optional(),
    showSignup: z.boolean().optional(),
    showTopics: z.boolean().optional(),
    showReadingTime: z.boolean().optional(),
  })
  .strict();
const patchBody = z
  .object({ email: emailChange.optional(), design: designChange.optional() })
  .strict();
const keyBody = z.object({ apiKey: z.string().trim().min(1).max(500) }).strict();

function keyRing(env: Env) {
  return createKeyRing([{ version: 1, key: env.MASTER_KEY }]);
}

function issue(parsed: z.ZodError) {
  const first = parsed.issues[0];
  const field = first?.path.join(".") || null;
  return error("invalid_input", first?.message ?? "Check the values and try again.", field);
}

/** Owner settings routes at /api/v1/settings. Every route needs a signed-in owner. */
export function settingsRoutes(options: SettingsRouteOptions = {}) {
  const app = new Hono<Environment>();

  async function actorOf(c: AppContext): Promise<Actor | null> {
    if (!c.env.SITE_URL || !c.env.BETTER_AUTH_SECRET || !c.env.MASTER_KEY) return null;
    const auth: Auth = createAuth({
      db: createDb(c.env.DB),
      email: emailFor(c.env),
      secret: c.env.BETTER_AUTH_SECRET,
      baseURL: c.env.SITE_URL,
    });
    const current = await auth.api.getSession({ headers: c.req.raw.headers });
    return actorFromSession(current);
  }

  function resendFetch(c: AppContext): typeof fetch {
    if (options.resendFetch) return options.resendFetch(c);
    return gateFetch(c.executionCtx.exports.ResendGate.getByName("resend"));
  }

  /** Every route starts here: a signed-in person, and a JSON body on writes. */
  app.use("*", async (c, next) => {
    const actor = await actorOf(c);
    if (!actor) {
      return c.json(error("not_signed_in", "Sign in to use settings."), 401);
    }
    if (actor.type !== "user" || actor.role !== "owner") {
      return c.json(error("not_allowed", "Only the owner can change settings."), 403);
    }
    if (c.req.method !== "GET" && !c.req.header("content-type")?.startsWith("application/json")) {
      return c.json(error("invalid_input", "Send the body as JSON."), 400);
    }
    c.set("actor", actor);
    await next();
  });

  const actor = (c: AppContext) => c.get("actor");

  app.get("/", async (c) => {
    const db = createDb(c.env.DB);
    const email = await getEmailSettings(db, keyRing(c.env), actor(c));
    return c.json({ email, design: await getSiteDesign(db, actor(c)) });
  });

  app.patch("/", async (c) => {
    const parsed = patchBody.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json(issue(parsed.error), 400);
    const db = createDb(c.env.DB);
    await saveEmailSettings(db, keyRing(c.env), actor(c), parsed.data.email ?? {});
    if (parsed.data.design) await saveSiteDesign(db, actor(c), parsed.data.design);
    return c.json({
      email: await getEmailSettings(db, keyRing(c.env), actor(c)),
      design: await getSiteDesign(db, actor(c)),
    });
  });

  /** Tests the key with Resend, and saves it only if Resend accepts it. */
  app.put("/email/resend-key", async (c) => {
    const parsed = keyBody.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json(issue(parsed.error), 400);
    const { apiKey } = parsed.data;
    await createResendAdmin({ apiKey, fetch: resendFetch(c) }).checkKey();
    const db = createDb(c.env.DB);
    await saveResendKey(db, keyRing(c.env), actor(c), apiKey);
    const settings = await getEmailSettings(db, keyRing(c.env), actor(c));
    return c.json({ connected: settings.connected, keyLastFour: settings.keyLastFour });
  });

  /** A Resend client made from the saved key, or null when no key is saved. */
  async function savedAdmin(c: AppContext): Promise<ResendAdmin | null> {
    const apiKey = await useSecret(createDb(c.env.DB), keyRing(c.env), RESEND_KEY_SECRET);
    return apiKey ? createResendAdmin({ apiKey, fetch: resendFetch(c) }) : null;
  }
  const notConnected = (c: AppContext) =>
    c.json(error("resend_not_connected", "Add your Resend key first."), 422);

  app.get("/email/segments", async (c) => {
    const admin = await savedAdmin(c);
    if (!admin) return notConnected(c);
    return c.json({ data: await admin.listSegments() });
  });

  app.get("/email/domains", async (c) => {
    const admin = await savedAdmin(c);
    if (!admin) return notConnected(c);
    const domains = (await admin.listDomains()).slice(0, 5);
    const data = [];
    for (const domain of domains) {
      data.push({ ...domain, records: await admin.getDomainRecords(domain.id) });
    }
    return c.json({ data });
  });

  app.onError((caught, c) => {
    if (caught instanceof CoreError) {
      const status = ({ invalid_input: 400, not_allowed: 403, not_found: 404 } as const)[
        caught.code
      ];
      return c.json(error(caught.code, caught.message, caught.field ?? null), status);
    }
    if (caught instanceof EmailError) {
      if (caught.code === "invalid_key" || caught.code === "send_only_key") {
        return c.json(error("invalid_input", caught.message, "apiKey"), 400);
      }
      return c.json(error("provider_error", caught.message), 502);
    }
    console.error("Unhandled error:", caught.name);
    return c.json(error("internal_error", "Something went wrong on our side. Try again."), 500);
  });

  return app;
}
