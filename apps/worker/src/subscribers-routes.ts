import {
  CoreError,
  countSubscribers,
  csvLine,
  eraseSubscriber,
  exportSubscribersPage,
  getSubscriber,
  listSubscribers,
  RESEND_KEY_SECRET,
  recordSubscribersExport,
  SUBSCRIBER_CSV_HEADER,
  type SubscriberItem,
  useSecret,
} from "@altpress/core";
import { createKeyRing } from "@altpress/crypto";
import { createDb, SUBSCRIBER_STATUSES } from "@altpress/db";
import { createResendAdmin, EmailError } from "@altpress/email";
import { type Context, Hono } from "hono";
import { z } from "zod";
import { type OwnerEnvironment, subscribersGuard } from "./owner-guard";
import { gateFetch } from "./resend-gate";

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
export function subscribersRoutes(
  options: { resendFetch?: (c: Context<OwnerEnvironment>) => typeof fetch } = {},
) {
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

  /**
   * The whole list as a CSV file (D-094), every status, oldest first. Owner only. The file is
   * written a page at a time, so a big list is never held in memory whole.
   */
  app.get("/export.csv", async (c) => {
    const db = createDb(c.env.DB);
    const actor = c.get("actor");
    // The first page is read before the answer starts, so a refusal is a normal JSON error.
    const first = await exportSubscribersPage(db, actor, null);
    await recordSubscribersExport(db, actor, (await countSubscribers(db, actor)).total);
    const encoder = new TextEncoder();
    let page = first;
    let started = false;
    const body = new ReadableStream<Uint8Array>({
      async pull(controller) {
        try {
          if (!started) {
            started = true;
            controller.enqueue(encoder.encode(csvLine(SUBSCRIBER_CSV_HEADER)));
          } else if (page.nextCursor) {
            page = await exportSubscribersPage(db, actor, page.nextCursor);
          } else {
            controller.close();
            return;
          }
          controller.enqueue(encoder.encode(page.text));
        } catch {
          // The file would be cut short. Stopping with an error is better than a file that looks whole.
          controller.error(new Error("The export stopped."));
        }
      },
    });
    const day = new Date().toISOString().slice(0, 10);
    return new Response(body, {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="subscribers-${day}.csv"`,
        "x-content-type-options": "nosniff",
      },
    });
  });

  /** Erases one reader: from Resend first, then here. Owner only, never a key (D-094). */
  app.delete("/:id", async (c) => {
    const db = createDb(c.env.DB);
    const ring = createKeyRing([{ version: 1, key: c.env.MASTER_KEY }]);
    const apiKey = await useSecret(db, ring, RESEND_KEY_SECRET);
    const fetchFn = options.resendFetch
      ? options.resendFetch(c)
      : gateFetch(c.executionCtx.exports.ResendGate.getByName("resend"));
    await eraseSubscriber(db, c.get("actor"), c.req.param("id"), {
      fingerprintKey: c.env.FINGERPRINT_KEY,
      deleteContact: apiKey
        ? (email) => createResendAdmin({ apiKey, fetch: fetchFn }).deleteContact(email)
        : null,
    });
    return c.json({ ok: true });
  });

  app.get("/count", async (c) =>
    c.json(await countSubscribers(createDb(c.env.DB), c.get("actor"))),
  );

  /** One reader with the story we keep (D-166). Same permission as the list. */
  app.get("/:id", async (c) => {
    const profile = await getSubscriber(createDb(c.env.DB), c.get("actor"), c.req.param("id"));
    return c.json({
      data: {
        ...present(profile),
        timeline: profile.timeline.map((event) => ({
          kind: event.kind,
          at: event.at.toISOString(),
        })),
      },
    });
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
