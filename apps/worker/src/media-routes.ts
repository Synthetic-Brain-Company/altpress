import {
  CoreError,
  IMAGE_TYPES,
  listMedia,
  maxUploadBytes,
  mediaKey,
  uploadMedia,
} from "@altpress/core";
import { createDb } from "@altpress/db";
import { IMAGE_WIDTHS } from "@altpress/editor";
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
 * When a smaller copy cannot be made, the reader still gets the picture: the original, as saved.
 * It is not kept in the Worker cache, and the browser may keep it for one minute only, so the
 * smaller copy is used again as soon as the Images binding works.
 */
async function originalInstead(
  env: Env,
  id: string,
  type: string | undefined,
  headers: Record<string, string>,
): Promise<Response> {
  const object = await env.BUCKET.get(mediaKey(id)).catch(() => null);
  if (!object)
    return new Response("The picture could not be loaded. Try again later.", { status: 502 });
  return new Response(object.body, {
    headers: { ...headers, "cache-control": "public, max-age=60", "content-type": type ?? "" },
  });
}

/** The file types an email program can show, by the type the picture was saved with. */
const SAME_TYPE_OUTPUT: Record<string, "image/jpeg" | "image/png" | "image/webp"> = {
  "image/jpeg": "image/jpeg",
  "image/png": "image/png",
  "image/webp": "image/webp",
};

/**
 * A smaller copy of a picture for `/media/{id}?w=800`. The original stays in R2 as it is. The copy
 * is made with the Images binding (never bigger than the original) and kept in the Worker cache
 * under its own address. A picture never changes, so a copy never goes stale. If the copy cannot be
 * made, the original is sent for a short time instead.
 *
 * The copy is WebP, which every browser shows. An email asks with `type=same` (D-139) and gets the
 * type the picture was saved with, because classic Outlook cannot show WebP and a PNG may be
 * see-through. A GIF is sent as it is, so it keeps its moving frames.
 */
async function smallerCopy(
  env: Env,
  origin: string,
  id: string,
  width: number,
  headers: Record<string, string>,
  sameType = false,
): Promise<Response> {
  const cacheKey = new Request(`${origin}/media/${id}?w=${width}${sameType ? "&type=same" : ""}`);
  const cache = (caches as unknown as { default: Cache }).default;
  const kept = await cache.match(cacheKey).catch(() => undefined);
  if (kept) return kept;

  const object = await env.BUCKET.get(mediaKey(id));
  const saved = object?.httpMetadata?.contentType;
  // Only the four picture types are resized. Anything else in the file's place is not served.
  if (!object || !IMAGE_TYPES.some((known) => known === saved)) {
    return new Response("Not found", { status: 404 });
  }
  // A moving picture would lose its frames in a copy, so it is sent as it is.
  if (sameType && saved === "image/gif") {
    return new Response(object.body, { headers: { ...headers, "content-type": saved } });
  }
  const format = sameType ? (SAME_TYPE_OUTPUT[saved ?? ""] ?? "image/webp") : "image/webp";
  let bytes: ArrayBuffer;
  try {
    const result = await env.IMAGES.input(object.body)
      .transform({ width, fit: "scale-down" })
      .output({ format });
    bytes = await result.response().arrayBuffer();
  } catch {
    console.error("A smaller picture could not be made. The original is sent instead.");
    return originalInstead(env, id, saved, headers);
  }
  const response = new Response(bytes, { headers: { ...headers, "content-type": format } });
  await cache.put(cacheKey, response.clone()).catch(() => {
    console.error("A smaller picture could not be kept in the cache.");
  });
  return response;
}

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
    const asked = c.req.query("w");
    if (asked !== undefined) {
      // Only a few fixed widths are made, so nobody can fill the cache with copies of every size.
      const width = /^[0-9]{1,5}$/.test(asked) ? Number(asked) : 0;
      if (!(IMAGE_WIDTHS as readonly number[]).includes(width)) {
        return c.text(`Ask for one of these widths: ${IMAGE_WIDTHS.join(", ")}.`, 400);
      }
      // Only the exact value `same` counts, so there are two copies of a width at most.
      const sameType = c.req.query("type") === "same";
      return smallerCopy(c.env, new URL(c.req.url).origin, id, width, headers, sameType);
    }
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
