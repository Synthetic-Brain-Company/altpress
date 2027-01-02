import {
  CoreError,
  createDraft,
  deletePost,
  deletePostForGood,
  emptyTrash,
  getPost,
  listPosts,
  listTrash,
  type PostSummary,
  publishPost,
  restorePost,
  type TrashedPost,
  unpublishPost,
  unschedulePost,
  updatePost,
} from "@altpress/core";
import { createDb } from "@altpress/db";
import { Hono } from "hono";
import { z } from "zod";
import { type OwnerEnvironment, staffGuard } from "./owner-guard";
import { startPublishWorkflow } from "./schedule";

function error(code: string, message: string, field: string | null = null) {
  return { error: { code, message, field } };
}

const createBody = z
  .object({
    title: z.string().max(500),
    subtitle: z.string().max(1000).optional(),
    // The text is a Tiptap document. packages/core checks its shape and size.
    content: z.record(z.string(), z.unknown()).optional(),
    // Tag names. packages/core checks each name and allows at most 5.
    tags: z.array(z.string().max(200)).max(50).optional(),
    // A category ID, or null for none. packages/core checks that it exists.
    categoryId: z.string().max(60).nullable().optional(),
    // A picture ID, or null for none. packages/core checks that it was uploaded.
    coverMediaId: z.string().max(60).nullable().optional(),
    // `page` makes an About or Contact page. It is a draft like any other (D-168).
    kind: z.enum(["post", "page"]).optional(),
  })
  .strict();

// Every field is optional. packages/core refuses a body with none of them.
const changeBody = z
  .object({
    title: z.string().max(500).optional(),
    subtitle: z.string().max(1000).optional(),
    content: z.record(z.string(), z.unknown()).optional(),
    tags: z.array(z.string().max(200)).max(50).optional(),
    // A picture ID, an author ID, or null to take it away. packages/core checks them.
    coverMediaId: z.string().max(60).nullable().optional(),
    authorId: z.string().max(100).nullable().optional(),
    // A category ID, or null to take the post out of its category.
    categoryId: z.string().max(60).nullable().optional(),
    seoTitle: z.string().max(500).optional(),
    seoDescription: z.string().max(1000).optional(),
    emailSubject: z.string().max(500).optional(),
    emailPreview: z.string().max(1000).optional(),
    slug: z.string().max(200).optional(),
  })
  .strict();

// An optional time (ISO 8601). Without it the post goes live at once. packages/core checks the time.
const publishBody = z.object({ scheduledAt: z.string().max(40).optional() }).strict();

const listQuery = z.object({
  status: z.string().max(20).optional(),
  q: z.string().max(500).optional(),
  tag: z.string().max(200).optional(),
  category: z.string().max(200).optional(),
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

/** The shape the API sends. Times are ISO 8601 in UTC. The text is not in a list. */
function present(post: PostSummary) {
  return {
    id: post.id,
    kind: post.kind,
    title: post.title,
    subtitle: post.subtitle,
    slug: post.slug,
    status: post.status,
    delivery: post.delivery,
    createdBy: post.createdBy,
    isSample: post.isSample,
    seoTitle: post.seoTitle,
    seoDescription: post.seoDescription,
    emailSubject: post.emailSubject,
    emailPreview: post.emailPreview,
    tags: post.tags.map(({ id, name, slug }) => ({ id, name, slug })),
    cover: post.cover,
    category: post.category,
    author: post.author,
    scheduledAt: post.scheduledAt?.toISOString() ?? null,
    publishedAt: post.publishedAt?.toISOString() ?? null,
    originalPublishedAt: post.originalPublishedAt?.toISOString() ?? null,
    createdAt: post.createdAt.toISOString(),
    updatedAt: post.updatedAt.toISOString(),
  };
}

const trashQuery = z.object({
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

function presentTrashed(post: TrashedPost) {
  return {
    ...present(post),
    deletedAt: post.deletedAt.toISOString(),
    purgeAt: post.purgeAt.toISOString(),
  };
}

function refuse(issue: z.core.$ZodIssue | undefined) {
  return error(
    "invalid_input",
    issue?.message ?? "Check the values and try again.",
    issue?.path.join(".") || null,
  );
}

/** Post routes at /api/v1/posts. Staff with a session only for now. Agent keys come with the key door. */
export function postsRoutes() {
  const app = new Hono<OwnerEnvironment>();
  app.use("*", staffGuard());

  app.get("/", async (c) => {
    const parsed = listQuery.safeParse(c.req.query());
    if (!parsed.success) return c.json(refuse(parsed.error.issues[0]), 400);
    const { q, ...rest } = parsed.data;
    const { items, nextCursor, counts, sampleCounts } = await listPosts(
      createDb(c.env.DB),
      c.get("actor"),
      {
        ...rest,
        search: q,
      },
    );
    return c.json({ data: items.map(present), nextCursor, counts, sampleCounts });
  });

  /** The trash: deleted posts, newest deletion first, with the day each goes for good. Owner or Editor. */
  app.get("/trash", async (c) => {
    const parsed = trashQuery.safeParse(c.req.query());
    if (!parsed.success) return c.json(refuse(parsed.error.issues[0]), 400);
    const { items, nextCursor } = await listTrash(createDb(c.env.DB), c.get("actor"), parsed.data);
    return c.json({ data: items.map(presentTrashed), nextCursor });
  });

  /**
   * Deletes every post in the trash for good, now (D-130). Owner or Editor, never a key. At most
   * 100 a time: `more` says if some are left. It cannot be undone.
   */
  app.post("/trash/empty", async (c) => {
    return c.json(await emptyTrash(createDb(c.env.DB), c.get("actor")));
  });

  /** Makes a draft, never a live post. `Idempotency-Key` makes a retry safe: 200 with the first draft. */
  app.post("/", async (c) => {
    const parsed = createBody.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json(refuse(parsed.error.issues[0]), 400);
    const { post, created } = await createDraft(createDb(c.env.DB), c.get("actor"), {
      ...parsed.data,
      idempotencyKey: c.req.header("idempotency-key") ?? undefined,
    });
    return c.json(present(post), created ? 201 : 200);
  });

  /** One post with its text (Tiptap JSON). */
  app.get("/:id", async (c) => {
    const post = await getPost(createDb(c.env.DB), c.get("actor"), c.req.param("id"));
    return c.json({ ...present(post), content: post.content });
  });

  /** Edits a draft, or any post for an Owner or Editor. Closes a waiting request to publish it. */
  app.patch("/:id", async (c) => {
    const parsed = changeBody.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json(refuse(parsed.error.issues[0]), 400);
    const post = await updatePost(
      createDb(c.env.DB),
      c.get("actor"),
      c.req.param("id"),
      parsed.data,
    );
    return c.json(present(post));
  });

  /** Deletes a post (Owner or Editor). 204 with no body. */
  app.delete("/:id", async (c) => {
    await deletePost(createDb(c.env.DB), c.get("actor"), c.req.param("id"));
    return c.body(null, 204);
  });

  /** Brings a deleted post back, as a draft. Owner or Editor only. */
  app.post("/:id/restore", async (c) => {
    return c.json(
      present(await restorePost(createDb(c.env.DB), c.get("actor"), c.req.param("id"))),
    );
  });

  /** Deletes one post in the trash for good (D-132). Owner or Editor, never a key. Not in the trash is 404. */
  app.post("/:id/purge", async (c) => {
    await deletePostForGood(createDb(c.env.DB), c.get("actor"), c.req.param("id"));
    return c.json({ removed: true });
  });

  /**
   * Makes a post live, or sets the time it goes live (`scheduledAt`). A person with the right role:
   * 200 with the post (`published`, or `scheduled`). A key with `publish:request` gets 202 with the
   * approval request. The post does not change until a person approves.
   */
  app.post("/:id/publish", async (c) => {
    const parsed = publishBody.safeParse((await c.req.json().catch(() => null)) ?? {});
    if (!parsed.success) return c.json(refuse(parsed.error.issues[0]), 400);
    const result = await publishPost(createDb(c.env.DB), c.get("actor"), c.req.param("id"), {
      scheduledAt: parsed.data.scheduledAt,
    });
    if (result.outcome === "waiting") {
      return c.json(
        {
          approval: {
            id: result.approval.id,
            status: "waiting",
            scheduledFor: result.approval.scheduledFor?.toISOString() ?? null,
          },
        },
        202,
      );
    }
    if (result.outcome === "scheduled" && result.post.scheduledAt) {
      await startPublishWorkflow(() => c.executionCtx, result.post.id, result.post.scheduledAt);
    }
    return c.json(present(result.post));
  });

  /** Cancels a schedule. The post goes back to a draft. Owner or Editor only. */
  app.post("/:id/unschedule", async (c) => {
    return c.json(
      present(await unschedulePost(createDb(c.env.DB), c.get("actor"), c.req.param("id"))),
    );
  });

  /** Takes a live post down. It goes back to a draft. Owner or Editor only. */
  app.post("/:id/unpublish", async (c) => {
    return c.json(
      present(await unpublishPost(createDb(c.env.DB), c.get("actor"), c.req.param("id"))),
    );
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
