import { assertCanReadBackups, CoreError, recordBackupDownload } from "@altpress/core";
import { createDb } from "@altpress/db";
import { Hono } from "hono";
import { BACKUP_HOUR_UTC, BACKUP_KEEP, keyForDate, listBackups } from "./backup";
import { type OwnerEnvironment, ownerGuard } from "./owner-guard";

function error(code: string, message: string, field: string | null = null) {
  return { error: { code, message, field } };
}

/**
 * Backup routes at /api/v1/backups. Owner only, never a key: a backup holds every subscriber's
 * address. The nightly backup itself is made by the clock (D-096). These routes only list and
 * hand out what is already in the owner's own R2 storage.
 */
export function backupsRoutes() {
  const app = new Hono<OwnerEnvironment>();
  app.use(
    "*",
    ownerGuard({
      signIn: "Sign in to see backups.",
      denied: "Only the owner can see backups.",
    }),
  );
  app.use("*", async (c, next) => {
    await next();
    c.header("cache-control", "no-store");
  });

  app.get("/", async (c) => {
    assertCanReadBackups(c.get("actor"));
    const items = await listBackups(c.env.BUCKET);
    return c.json({
      data: items.map((item) => ({
        date: item.date,
        size: item.size,
        madeAt: item.madeAt.toISOString(),
      })),
      keep: BACKUP_KEEP,
      hourUtc: BACKUP_HOUR_UTC,
    });
  });

  app.get("/:date", async (c) => {
    const actor = c.get("actor");
    assertCanReadBackups(actor);
    // The address ends in `.zip`, so a browser saves it with the right name.
    const date = c.req.param("date").replace(/\.zip$/, "");
    const key = keyForDate(date);
    const object = key ? await c.env.BUCKET.get(key) : null;
    if (!key || !object)
      return c.json(error("not_found", "There is no backup for that date."), 404);
    await recordBackupDownload(createDb(c.env.DB), actor, key);
    return new Response(object.body, {
      headers: {
        "content-type": "application/zip",
        "content-length": String(object.size),
        "content-disposition": `attachment; filename="altpress-backup-${date}.zip"`,
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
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
    console.error("Unhandled error:", caught.name);
    return c.json(error("internal_error", "Something went wrong on our side. Try again."), 500);
  });

  return app;
}
