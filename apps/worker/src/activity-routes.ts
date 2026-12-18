import { CoreError, listActivity } from "@altpress/core";
import { createDb } from "@altpress/db";
import { Hono } from "hono";
import { z } from "zod";
import { type OwnerEnvironment, ownerGuard } from "./owner-guard";

function error(code: string, message: string, field: string | null = null) {
  return { error: { code, message, field } };
}

const listQuery = z.object({
  who: z.string().max(20).optional(),
  kind: z.string().max(30).optional(),
  days: z.coerce.number().int().optional(),
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

/** The details of an entry never hold a secret. If they are not JSON, they are shown as empty. */
function parseDetails(text: string): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(text);
    return typeof value === "object" && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

/** The activity log at /api/v1/activity. Only a signed-in owner may read it. Never a key. */
export function activityRoutes() {
  const app = new Hono<OwnerEnvironment>();
  app.use(
    "*",
    ownerGuard({
      signIn: "Sign in to see the activity log.",
      denied: "Only the owner can see the activity log.",
    }),
  );

  app.get("/", async (c) => {
    const parsed = listQuery.safeParse(c.req.query());
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return c.json(
        error(
          "invalid_input",
          issue?.message ?? "Check the values and try again.",
          issue?.path.join(".") || null,
        ),
        400,
      );
    }
    const { items, nextCursor } = await listActivity(
      createDb(c.env.DB),
      c.get("actor"),
      parsed.data,
    );
    return c.json({
      data: items.map((entry) => ({
        id: entry.id,
        at: entry.at.toISOString(),
        actorType: entry.actorType,
        actorId: entry.actorId,
        actorName: entry.actorName,
        action: entry.action,
        targetType: entry.targetType,
        targetId: entry.targetId,
        details: parseDetails(entry.details),
      })),
      nextCursor,
    });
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
