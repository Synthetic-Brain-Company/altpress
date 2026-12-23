import { CoreError, countSubscribers, listSubscribers, type SubscriberItem } from "@altpress/core";
import { createDb, SUBSCRIBER_STATUSES } from "@altpress/db";
import { Hono } from "hono";
import { z } from "zod";
import { type OwnerEnvironment, subscribersGuard } from "./owner-guard";

function error(code: string, message: string, field: string | null = null) {
  return { error: { code, message, field } };
}

const listQuery = z.object({
  status: z.enum(SUBSCRIBER_STATUSES, "This status is not one we know.").optional(),
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

/** The shape the API sends. Times are ISO 8601 in UTC. */
function present(item: SubscriberItem) {
  return {
    id: item.id,
    email: item.email,
    status: item.status,
    source: item.source,
    joinedAt: item.joinedAt.toISOString(),
    confirmedAt: item.confirmedAt ? item.confirmedAt.toISOString() : null,
    readingInsights: item.readingInsights,
  };
}

/**
 * Subscriber routes at /api/v1/subscribers. Owner or Editor with a session, or a key with
 * `subscribers:read`. Nobody else sees an address. The list is never cached.
 */
export function subscribersRoutes() {
  const app = new Hono<OwnerEnvironment>();
  app.use("*", subscribersGuard());
  app.use("*", async (c, next) => {
    await next();
    c.header("cache-control", "no-store");
  });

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
    const { items, nextCursor } = await listSubscribers(
      createDb(c.env.DB),
      c.get("actor"),
      parsed.data,
    );
    return c.json({ data: items.map(present), nextCursor });
  });

  app.get("/count", async (c) =>
    c.json(await countSubscribers(createDb(c.env.DB), c.get("actor"))),
  );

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
