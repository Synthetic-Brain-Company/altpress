import {
  CoreError,
  completeSetup,
  DESIGN_ACCENTS,
  DESIGN_HEADINGS,
  DESIGN_THEMES,
  getBotCheck,
  getEmailSettings,
  getResendWebhookStatus,
  getSetupState,
  getSiteCode,
  getSiteDesign,
  getSiteMenu,
  READER_THEMES,
  RESEND_KEY_SECRET,
  refuseSwitchedOffCode,
  saveBotCheck,
  saveEmailSettings,
  saveResendKey,
  saveResendWebhookSecret,
  saveSiteCode,
  saveSiteDesign,
  saveSiteMenu,
  saveSiteName,
  turnOffBotCheck,
  useSecret,
} from "@altpress/core";
import { createKeyRing } from "@altpress/crypto";
import { createDb } from "@altpress/db";
import { createResendAdmin, EmailError, type ResendAdmin } from "@altpress/email";
import { type Context, Hono } from "hono";
import { z } from "zod";
import { type OwnerEnvironment, ownerGuard } from "./owner-guard";
import { gateFetch } from "./resend-gate";
import { checkTurnstileSecret } from "./turnstile";

type Environment = OwnerEnvironment;
type AppContext = Context<Environment>;

export interface SettingsRouteOptions {
  /** Tests pass a fake. A real site goes through the ResendGate Durable Object. */
  resendFetch?: (c: AppContext) => typeof fetch;
  /** Tests pass a fake for the Turnstile check. */
  turnstileFetch?: typeof fetch;
}

function error(code: string, message: string, field: string | null = null) {
  return { error: { code, message, field } };
}

const ID_PATTERN = /^[A-Za-z0-9_-]{1,100}$/;

const emailChange = z
  .object({
    fromName: z.string().max(200).optional(),
    fromAddress: z.string().max(300).optional(),
    postalAddress: z.string().max(700).optional(),
    segmentId: z.string().regex(ID_PATTERN, "Choose a segment from the list.").optional(),
  })
  .strict();
const designChange = z
  .object({
    readerTheme: z.enum(READER_THEMES).optional(),
    theme: z.enum(DESIGN_THEMES).optional(),
    accent: z.enum(DESIGN_ACCENTS).optional(),
    headings: z.enum(DESIGN_HEADINGS).optional(),
    tagline: z.string().max(500).optional(),
    showSignup: z.boolean().optional(),
    showTopics: z.boolean().optional(),
    showReadingTime: z.boolean().optional(),
  })
  .strict();
// The checks that matter (the ID patterns, the 10,000 character limit) are in core, with their messages.
const siteCodeChange = z
  .object({
    gaId: z.string().max(100).optional(),
    gtmId: z.string().max(100).optional(),
    head: z.string().max(20_000).optional(),
    bodyStart: z.string().max(20_000).optional(),
    bodyEnd: z.string().max(20_000).optional(),
  })
  .strict();
const patchBody = z
  .object({
    email: emailChange.optional(),
    siteCode: siteCodeChange.optional(),
    design: designChange.optional(),
    site: z
      .object({ name: z.string().max(500).optional() })
      .strict()
      .optional(),
    // core checks the labels and that each slug is a published page.
    menu: z
      .object({
        items: z.array(
          z.object({ label: z.string().max(200), slug: z.string().max(200) }).strict(),
        ),
      })
      .strict()
      .optional(),
    // Setup can be marked done, and never undone.
    setup: z
      .object({ completed: z.literal(true).optional() })
      .strict()
      .optional(),
  })
  .strict();
// Checked here before the call to Turnstile, so a wrong shape never causes a network call.
const TURNSTILE_KEY = /^[0-9A-Za-z_-]{8,200}$/;
const botCheckBody = z
  .object({
    siteKey: z
      .string()
      .trim()
      .regex(TURNSTILE_KEY, "Paste the site key from Cloudflare Turnstile."),
    secretKey: z
      .string()
      .trim()
      .regex(TURNSTILE_KEY, "Paste the secret key from Cloudflare Turnstile."),
  })
  .strict();
// Resend shows the secret as `whsec_` and base64 text.
const webhookBody = z
  .object({
    signingSecret: z
      .string()
      .trim()
      .regex(
        /^whsec_[A-Za-z0-9+/]{16,200}={0,2}$/,
        "Paste the signing secret that starts with whsec_.",
      ),
  })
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

  function resendFetch(c: AppContext): typeof fetch {
    if (options.resendFetch) return options.resendFetch(c);
    return gateFetch(c.executionCtx.exports.ResendGate.getByName("resend"));
  }

  app.use("*", ownerGuard());

  const actor = (c: AppContext) => c.get("actor");

  /** Every settings group the dashboard reads. The key is never in it, only its last 4 characters. */
  async function snapshot(c: AppContext) {
    const db = createDb(c.env.DB);
    const [email, design, siteCode, setup, botCheck, menu] = await Promise.all([
      getEmailSettings(db, keyRing(c.env), actor(c)),
      getSiteDesign(db, actor(c)),
      getSiteCode(db, actor(c)),
      getSetupState(db, actor(c)),
      getBotCheck(db, actor(c)),
      getSiteMenu(db, actor(c)),
    ]);
    return {
      email,
      botCheck,
      design,
      siteCode,
      menu,
      site: { name: setup.siteName },
      setup: { completed: setup.completed },
    };
  }

  app.get("/", async (c) => c.json(await snapshot(c)));

  app.patch("/", async (c) => {
    const parsed = patchBody.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json(issue(parsed.error), 400);
    const db = createDb(c.env.DB);
    const { email, design, siteCode, site, setup, menu } = parsed.data;
    // Tag Manager and own code are switched off before launch (D-146): text is refused, blanks
    // are ignored. This runs first, so a refused change saves nothing.
    const codeChange = siteCode ? refuseSwitchedOffCode(siteCode) : undefined;
    if (site?.name !== undefined) await saveSiteName(db, actor(c), site.name);
    await saveEmailSettings(db, keyRing(c.env), actor(c), email ?? {});
    if (design) await saveSiteDesign(db, actor(c), design);
    if (menu) await saveSiteMenu(db, actor(c), menu.items);
    if (codeChange) await saveSiteCode(db, actor(c), codeChange);
    if (setup?.completed) await completeSetup(db, actor(c));
    return c.json(await snapshot(c));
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

  app.get("/email/webhook", async (c) =>
    c.json(await getResendWebhookStatus(createDb(c.env.DB), actor(c))),
  );

  /** Saves the signing secret of the Resend webhook (the owner copies it from Resend). */
  app.put("/email/webhook", async (c) => {
    const parsed = webhookBody.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json(issue(parsed.error), 400);
    const db = createDb(c.env.DB);
    await saveResendWebhookSecret(db, keyRing(c.env), actor(c), parsed.data.signingSecret);
    return c.json(await getResendWebhookStatus(db, actor(c)));
  });

  /** Tests the Turnstile secret key, and saves both keys only if the secret is right. */
  app.put("/bot-check", async (c) => {
    const parsed = botCheckBody.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json(issue(parsed.error), 400);
    const outcome = await checkTurnstileSecret(parsed.data.secretKey, options.turnstileFetch);
    if (outcome === "invalid") {
      return c.json(
        error(
          "invalid_input",
          "Turnstile does not accept this secret key. Check it and try again.",
          "secretKey",
        ),
        400,
      );
    }
    if (outcome === "unavailable") {
      return c.json(
        error("provider_error", "Could not reach Turnstile. Try again in a minute."),
        502,
      );
    }
    const db = createDb(c.env.DB);
    await saveBotCheck(db, keyRing(c.env), actor(c), parsed.data);
    return c.json(await getBotCheck(db, actor(c)));
  });

  app.delete("/bot-check", async (c) => {
    const db = createDb(c.env.DB);
    await turnOffBotCheck(db, actor(c));
    return c.json(await getBotCheck(db, actor(c)));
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
      const status = (
        { invalid_input: 400, not_allowed: 403, not_found: 404, conflict: 409 } as const
      )[caught.code];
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
