import {
  CoreError,
  IMAGE_TYPES,
  listMedia,
  maxUploadBytes,
  mediaKey,
  uploadMedia,
} from "@altpress/core";
import { createDb } from "@altpress/db";
import { Hono } from "hono";
import { z } from "zod";
import { type OwnerEnvironment, staffGuard } from "./owner-guard";

function error(code: string, message: string, field: string | null = null) {
  return { error: { code, message, field } };
}

const listQuery = z.object({
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

// A form has some framing around the file. This much extra is allowed on top of the file limit.
const FORM_OVERHEAD_BYTES = 64 * 1024;

/**
 * Picture upload at /api/v1/media. Staff with a session, or a key with `media:write`. The file
 * comes as a form field named `file`. The type and size are read from the bytes (packages/core).
 */
export function mediaRoutes() {
  const app = new Hono<OwnerEnvironment>();
  app.use("*", staffGuard({ upload: true }));

  /** The library: uploaded pictures, newest first, a page at a time. */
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
    const { items, nextCursor } = await listMedia(createDb(c.env.DB), c.get("actor"), parsed.data);
    return c.json({
      data: items.map(({ createdAt, ...picture }) => ({
        ...picture,
        createdAt: createdAt.toISOString(),
      })),
      nextCursor,
    });
  });

  app.post("/", async (c) => {
    const db = createDb(c.env.DB);
    const limit = await maxUploadBytes(db);
    // The whole upload is read into memory, so a size must be declared and must fit first.
    const declared = Number(c.req.header("content-length"));
    if (!Number.isFinite(declared) || declared <= 0) {
      return c.json(
        error("invalid_input", "The upload has no size. Send it as a normal form.", "file"),
        400,
      );
    }
    if (declared > limit + FORM_OVERHEAD_BYTES) {
      return c.json(
        error("invalid_input", "This picture is too big. Make it smaller and try again.", "file"),
        400,
      );
    }
    const form = await c.req.formData().catch(() => null);
    const file = form?.get("file");
    if (!(file instanceof File)) {
      return c.json(
        error("invalid_input", "Send the picture in a form field named file.", "file"),
        400,
      );
    }
    const record = await uploadMedia(db, c.env.BUCKET, c.get("actor"), {
      bytes: new Uint8Array(await file.arrayBuffer()),
      filename: file.name,
    });
    return c.json(record, 201);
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

const MEDIA_ID = /^med_[0-9A-Za-z]{24}$/;

/**
 * `/media/{id}`: serves an uploaded picture to anyone. A picture never changes once it is saved, so
 * browsers may keep it for a year. The type comes from what we saved (never from the address), only
 * the four picture types are ever sent, and the file cannot run anything.
 */
export function mediaFileRoute() {
  const app = new Hono<{ Bindings: Env }>();
  app.get("/media/:id", async (c) => {
    const id = c.req.param("id");
    if (!MEDIA_ID.test(id)) return c.text("Not found", 404);
    const key = mediaKey(id);
    const headers = {
      "cache-control": "public, max-age=31536000, immutable",
      "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'; sandbox",
    };
    // A browser that already has the file asks with its tag. Only the tag is read to answer.
    const known = c.req.header("if-none-match");
    if (known) {
      const head = await c.env.BUCKET.head(key);
      if (!head) return c.text("Not found", 404);
      if (head.httpEtag === known) return c.body(null, 304, { ...headers, etag: head.httpEtag });
    }
    const object = await c.env.BUCKET.get(key);
    if (!object) return c.text("Not found", 404);
    const saved = object.httpMetadata?.contentType;
    const type = IMAGE_TYPES.find((known) => known === saved) ?? "application/octet-stream";
    return c.body(object.body, 200, { ...headers, "content-type": type, etag: object.httpEtag });
  });
  return app;
}
