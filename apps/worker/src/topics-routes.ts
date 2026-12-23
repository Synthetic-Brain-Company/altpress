import {
  assertCanAddTopic,
  CoreError,
  listTopics,
  RESEND_KEY_SECRET,
  saveTopic,
  type TopicItem,
  useSecret,
} from "@altpress/core";
import { createKeyRing } from "@altpress/crypto";
import { createDb } from "@altpress/db";
import { createResendAdmin, EmailError } from "@altpress/email";
import { type Context, Hono } from "hono";
import { z } from "zod";
import { type OwnerEnvironment, staffGuard } from "./owner-guard";
import { gateFetch } from "./resend-gate";

function error(code: string, message: string, field: string | null = null) {
  return { error: { code, message, field } };
}

// packages/core checks the words and has the last word. This only makes sure the body has the right shape.
const createBody = z
  .object({
    name: z.string().max(200),
    description: z.string().max(1000).optional(),
    defaultSubscription: z.string().max(20),
  })
  .strict();

/** The shape the API sends. The Resend topic ID is never part of it. */
function present(item: TopicItem) {
  return {
    id: item.id,
    name: item.name,
    description: item.description,
    defaultSubscription: item.defaultSubscription,
    createdAt: item.createdAt.toISOString(),
  };
}

/**
 * Topic routes at /api/v1/topics. A topic is a kind of email readers can choose to get. Anyone who
 * may read subscribers or ask for a send may list them. Only the owner may add one, and a key never
 * may: a topic is made in the owner's own Resend account by a person's click.
 */
export function topicsRoutes(
  options: { resendFetch?: (c: Context<OwnerEnvironment>) => typeof fetch } = {},
) {
  const app = new Hono<OwnerEnvironment>();
  app.use("*", staffGuard());
  app.use("*", async (c, next) => {
    await next();
    c.header("cache-control", "no-store");
  });

  app.get("/", async (c) => {
    const items = await listTopics(createDb(c.env.DB), c.get("actor"));
    return c.json({ data: items.map(present) });
  });

  app.post("/", async (c) => {
    const parsed = createBody.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      const first = parsed.error.issues[0];
      return c.json(
        error(
          "invalid_input",
          first?.message ?? "Check the values and try again.",
          first?.path.join(".") || null,
        ),
        400,
      );
    }
    const db = createDb(c.env.DB);
    const ring = createKeyRing([{ version: 1, key: c.env.MASTER_KEY }]);
    const actor = c.get("actor");
    // Every check that does not need Resend comes first, so a refused topic is never made there.
    const clean = await assertCanAddTopic(db, actor, parsed.data);
    const apiKey = await useSecret(db, ring, RESEND_KEY_SECRET);
    if (!apiKey) return c.json(error("resend_not_connected", "Add your Resend key first."), 422);
    const fetchFn = options.resendFetch
      ? options.resendFetch(c)
      : gateFetch(c.executionCtx.exports.ResendGate.getByName("resend"));
    // One try only. A second call would make a second topic in Resend.
    const resendTopicId = await createResendAdmin({ apiKey, fetch: fetchFn }).createTopic(clean);
    const item = await saveTopic(db, ring, actor, clean, resendTopicId);
    return c.json(present(item), 201);
  });

  app.onError((caught, c) => {
    if (caught instanceof CoreError) {
      const status = (
        { invalid_input: 400, not_allowed: 403, not_found: 404, conflict: 409 } as const
      )[caught.code];
      return c.json(error(caught.code, caught.message, caught.field), status);
    }
    if (caught instanceof EmailError) {
      return c.json(error("email_failed", caught.message), 502);
    }
    console.error("Unhandled error:", caught.name);
    return c.json(error("internal_error", "Something went wrong on our side. Try again."), 500);
  });

  return app;
}
