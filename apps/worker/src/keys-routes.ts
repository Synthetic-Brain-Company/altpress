import {
  AGENT_SCOPES,
  type AgentKeyRecord,
  CoreError,
  createAgentKey,
  listAgentKeys,
  revokeAgentKey,
} from "@altpress/core";
import { createDb } from "@altpress/db";
import { Hono } from "hono";
import { z } from "zod";
import { type OwnerEnvironment, ownerGuard } from "./owner-guard";

function error(code: string, message: string, field: string | null = null) {
  return { error: { code, message, field } };
}

const createBody = z
  .object({
    name: z.string().max(200),
    scopes: z
      .array(z.enum(AGENT_SCOPES))
      .min(1, "Choose at least one scope.")
      .max(AGENT_SCOPES.length),
    // An ISO 8601 time, or nothing for a key that does not end.
    expiresAt: z.iso.datetime().nullable().optional(),
  })
  .strict();

/** The shape the API sends. Times are ISO 8601 in UTC. The secret is never part of it. */
function present(key: AgentKeyRecord) {
  return {
    id: key.id,
    name: key.name,
    lastFour: key.lastFour,
    scopes: key.scopes,
    expiresAt: key.expiresAt?.toISOString() ?? null,
    lastUsedAt: key.lastUsedAt?.toISOString() ?? null,
    createdAt: key.createdAt.toISOString(),
  };
}

/** Agent key routes at /api/v1/keys. Only a signed-in owner may call them. Never a key. */
export function keysRoutes() {
  const app = new Hono<OwnerEnvironment>();
  app.use("*", ownerGuard());

  app.get("/", async (c) => {
    const keys = await listAgentKeys(createDb(c.env.DB), c.get("actor"));
    return c.json({ data: keys.map(present) });
  });

  /** The answer holds the secret once. Nothing else in the API can show it again. */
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
    const { name, scopes, expiresAt } = parsed.data;
    const { key, secret } = await createAgentKey(createDb(c.env.DB), c.get("actor"), {
      name,
      scopes,
      expiresAt: expiresAt ? new Date(expiresAt) : null,
    });
    c.header("cache-control", "no-store");
    return c.json({ ...present(key), secret }, 201);
  });

  app.delete("/:id", async (c) => {
    await revokeAgentKey(createDb(c.env.DB), c.get("actor"), c.req.param("id"));
    return c.body(null, 204);
  });

  app.onError((caught, c) => {
    if (caught instanceof CoreError) {
      const status = (
        { invalid_input: 400, not_allowed: 403, not_found: 404, conflict: 409 } as const
      )[caught.code];
      return c.json(error(caught.code, caught.message, caught.field), status);
    }
    console.error("Unhandled error:", caught.name);
    return c.json(error("internal_error", "Something went wrong on our side. Try again."), 500);
  });

  return app;
}
