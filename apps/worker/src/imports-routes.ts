import { CoreError, importSubscribers, MAX_IMPORT_PEOPLE } from "@altpress/core";
import { createDb } from "@altpress/db";
import { Hono } from "hono";
import { z } from "zod";
import { sitePictureSource } from "./import-pictures";
import { importSubstackPost } from "./import-substack";
import { importWordpressPost } from "./import-wordpress";
import { type OwnerEnvironment, ownerGuard } from "./owner-guard";

function error(code: string, message: string, field: string | null = null) {
  return { error: { code, message, field } };
}

/** The biggest post the route reads. A post is far smaller. Big ones are refused, not cut. */
export const MAX_HTML_LENGTH = 2_000_000;

const postBody = z
  .object({
    sourceId: z.string().min(1).max(150),
    title: z.string().max(2000),
    subtitle: z.string().max(5000).default(""),
    slug: z.string().max(300).default(""),
    html: z.string().max(MAX_HTML_LENGTH, "This post is too big to import."),
    publishedAt: z.string().max(40).nullable().default(null),
  })
  .strict();

const wordpressBody = z
  .object({
    siteUrl: z.string().min(1).max(300),
    sourceId: z.string().min(1).max(150),
    type: z.enum(["post", "page"]).default("post"),
    title: z.string().max(2000),
    slug: z.string().max(300).default(""),
    path: z.string().max(400).default(""),
    tags: z.array(z.string().max(200)).max(100).default([]),
    category: z.string().max(200).nullable().default(null),
    html: z.string().max(MAX_HTML_LENGTH, "This post is too big to import."),
    publishedAt: z.string().max(40).nullable().default(null),
  })
  .strict();

const peopleBody = z
  .object({
    people: z
      .array(
        z
          .object({
            email: z.string().max(400),
            joinedAt: z.string().max(40).nullable().default(null),
          })
          .strict(),
      )
      .min(1)
      .max(MAX_IMPORT_PEOPLE),
  })
  .strict();

function invalidBody(error: z.ZodError) {
  const issue = error.issues[0];
  return {
    error: {
      code: "invalid_input",
      message: issue?.message ?? "Check the values and try again.",
      field: issue?.path.join(".") || null,
    },
  };
}

/**
 * Import routes at /api/v1/imports. Owner only, never a key. The dashboard opens the Substack zip
 * on the writer's computer and sends one post at a time, so no big file reaches the Worker.
 * Every post comes in as a draft (D-097).
 */
export function importsRoutes(options: { fetchFn?: typeof fetch } = {}) {
  const app = new Hono<OwnerEnvironment>();
  app.use(
    "*",
    ownerGuard({
      signIn: "Sign in to import posts.",
      denied: "Only the owner can import posts.",
    }),
  );

  app.post("/substack/posts", async (c) => {
    const parsed = postBody.safeParse(await c.req.json().catch(() => null));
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
    const result = await importSubstackPost(
      createDb(c.env.DB),
      c.env.BUCKET,
      c.get("actor"),
      parsed.data,
      options.fetchFn,
    );
    c.header("cache-control", "no-store");
    return c.json({ data: result }, result.created ? 201 : 200);
  });

  // The same call for two sources: the route says where the list came from (D-101, D-102).
  for (const [path, source] of [
    ["/substack/subscribers", "substack"],
    ["/subscribers", "csv"],
  ] as const) {
    app.post(path, async (c) => {
      const parsed = peopleBody.safeParse(await c.req.json().catch(() => null));
      if (!parsed.success) return c.json(invalidBody(parsed.error), 400);
      const result = await importSubscribers(createDb(c.env.DB), c.get("actor"), {
        source,
        people: parsed.data.people,
      });
      c.header("cache-control", "no-store");
      return c.json({ data: result });
    });
  }

  app.post("/wordpress/posts", async (c) => {
    const parsed = wordpressBody.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json(invalidBody(parsed.error), 400);
    if (!sitePictureSource(parsed.data.siteUrl)) {
      return c.json(
        error(
          "invalid_input",
          "The site address cannot be used. Use the address of the site.",
          "siteUrl",
        ),
        400,
      );
    }
    const result = await importWordpressPost(
      createDb(c.env.DB),
      c.env.BUCKET,
      c.get("actor"),
      parsed.data,
      options.fetchFn,
    );
    c.header("cache-control", "no-store");
    return c.json({ data: result }, result.created ? 201 : 200);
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
