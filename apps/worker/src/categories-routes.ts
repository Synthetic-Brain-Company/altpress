import { CoreError, createCategory, listCategories } from "@altpress/core";
import { createDb } from "@altpress/db";
import { Hono } from "hono";
import { z } from "zod";
import { type OwnerEnvironment, staffGuard } from "./owner-guard";

function error(code: string, message: string, field: string | null = null) {
  return { error: { code, message, field } };
}

const createBody = z.object({ name: z.string().max(200) }).strict();

/** Category routes at /api/v1/categories. Staff, or an agent key with the scope in docs/API.md. */
export function categoriesRoutes() {
  const app = new Hono<OwnerEnvironment>();
  app.use("*", staffGuard());

  app.get("/", async (c) => {
    const categories = await listCategories(createDb(c.env.DB), c.get("actor"));
    return c.json({ data: categories });
  });

  /** Makes a category (Owner or Editor). If one with the same address is there, 200 with that one. */
  app.post("/", async (c) => {
    const parsed = createBody.safeParse(await c.req.json().catch(() => null));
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
    const { category, created } = await createCategory(
      createDb(c.env.DB),
      c.get("actor"),
      parsed.data.name,
    );
    return c.json(category, created ? 201 : 200);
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
