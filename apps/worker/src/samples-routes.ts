import { CoreError, removeSamples, sampleSummary } from "@altpress/core";
import { createDb } from "@altpress/db";
import { Hono } from "hono";
import { type OwnerEnvironment, samplesGuard } from "./owner-guard";

function error(code: string, message: string, field: string | null = null) {
  return { error: { code, message, field } };
}

/**
 * Sample content at /api/v1/samples (D-151). Owner or Editor with a session. An agent key is never
 * accepted (it gets 401, as if it had not signed in), and there is no MCP tool for this. The
 * question "Remove all sample content?" is asked in the dashboard before the DELETE is sent.
 */
export function samplesRoutes() {
  const app = new Hono<OwnerEnvironment>();
  app.use("*", samplesGuard());

  /** How many sample posts, pages and pictures the site still has. The banner reads this. */
  app.get("/", async (c) => {
    c.header("cache-control", "no-store");
    return c.json(await sampleSummary(createDb(c.env.DB), c.get("actor")));
  });

  /** Removes every sample post and page, their pictures, and the categories and tags only they used. */
  app.delete("/", async (c) => {
    c.header("cache-control", "no-store");
    return c.json(await removeSamples(createDb(c.env.DB), c.env.BUCKET, c.get("actor")));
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
