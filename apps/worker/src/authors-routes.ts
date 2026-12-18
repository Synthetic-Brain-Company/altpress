import { CoreError, listAuthors } from "@altpress/core";
import { createDb } from "@altpress/db";
import { Hono } from "hono";
import { type OwnerEnvironment, staffGuard } from "./owner-guard";

function error(code: string, message: string, field: string | null = null) {
  return { error: { code, message, field } };
}

/** `GET /api/v1/authors`: the team members a post may name as its author. Staff only. */
export function authorsRoutes() {
  const app = new Hono<OwnerEnvironment>();
  app.use("*", staffGuard());

  app.get("/", async (c) => {
    return c.json({ data: await listAuthors(createDb(c.env.DB), c.get("actor")) });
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
