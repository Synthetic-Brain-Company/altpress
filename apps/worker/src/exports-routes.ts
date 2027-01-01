import { CoreError, exportSummary, readSettingForServer, recordSiteExport } from "@altpress/core";
import { createDb } from "@altpress/db";
import { Hono } from "hono";
import { siteZip, sizeProblem } from "./export-zip";
import { type OwnerEnvironment, ownerGuard } from "./owner-guard";

function error(code: string, message: string, field: string | null = null) {
  return { error: { code, message, field } };
}

/** `?includeSamples=true` puts the sample posts and pictures in the zip. Off unless asked (D-151). */
function optionsOf(query: Record<string, string | undefined>) {
  return { includeSamples: query.includeSamples === "true" };
}

/**
 * Export routes at /api/v1/exports. Owner only, never a key: a zip holds every subscriber's address.
 * The zip is built while it downloads. Nothing is saved on the site (D-095).
 */
export function exportsRoutes() {
  const app = new Hono<OwnerEnvironment>();
  app.use(
    "*",
    ownerGuard({
      signIn: "Sign in to export your site.",
      denied: "Only the owner can export the site.",
    }),
  );

  /** What a zip would hold, so the page can show it and warn before anyone clicks. */
  app.get("/summary", async (c) => {
    const summary = await exportSummary(
      createDb(c.env.DB),
      c.get("actor"),
      optionsOf(c.req.query()),
    );
    c.header("cache-control", "no-store");
    return c.json({ ...summary, problem: sizeProblem(summary) });
  });

  app.get("/site.zip", async (c) => {
    const db = createDb(c.env.DB);
    const actor = c.get("actor");
    const options = optionsOf(c.req.query());
    const summary = await exportSummary(db, actor, options);
    const tooBig = sizeProblem(summary);
    if (tooBig) return c.json(error("export_too_large", tooBig), 409);
    await recordSiteExport(db, actor, summary);
    const siteName = String((await readSettingForServer(db, "site.name")) ?? "Your site");
    const day = new Date().toISOString().slice(0, 10);
    return new Response(siteZip(db, c.env.BUCKET, actor, siteName, summary, new Date(), options), {
      headers: {
        "content-type": "application/zip",
        "content-disposition": `attachment; filename="site-export-${day}.zip"`,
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
