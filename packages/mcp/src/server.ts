import {
  type Actor,
  type ApprovalRecord,
  CoreError,
  countSubscriberStatuses,
  createDraft,
  getPost,
  listApprovals,
  listCategories,
  listMedia,
  listPosts,
  listTags,
  type PostSummary,
  publishPost,
  sendIssue,
  updatePost,
} from "@altpress/core";
import type { Db } from "@altpress/db";
import { renderMarkdown } from "@altpress/editor";
import { type CallToolResult, McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { textToDoc } from "./text";

/** The tools in this release. A tool's name, input and output fields are never removed or renamed. */
export const TOOL_NAMES = [
  "search_posts",
  "get_post",
  "create_draft",
  "update_draft",
  "request_publish",
  "request_send",
  "list_approvals",
  "list_tags",
  "list_categories",
  "list_media",
  "list_subscribers_count",
] as const;

/** The scopes the tools above use. A connected app (OAuth) can be given these and no others. */
export const MCP_SCOPES = [
  "posts:read",
  "drafts:write",
  "publish:request",
  "approvals:read",
  "media:write",
] as const;

/** The keys that open Resend's saved settings. The type comes from the one function that needs it. */
type KeyRing = Parameters<typeof sendIssue>[1];

const labelShape = z.object({ id: z.string(), name: z.string(), slug: z.string() });

const postFields = {
  id: z.string(),
  title: z.string(),
  subtitle: z.string(),
  slug: z.string(),
  status: z.enum(["draft", "scheduled", "published"]),
  createdBy: z.enum(["person", "agent"]),
  scheduledAt: z.string().nullable(),
  publishedAt: z.string().nullable(),
  updatedAt: z.string(),
  tags: z.array(labelShape),
  category: labelShape.nullable(),
  cover: z
    .object({ id: z.string(), url: z.string(), width: z.number(), height: z.number() })
    .nullable(),
};
const postShape = z.object(postFields);

function postOut(post: PostSummary): z.infer<typeof postShape> {
  return {
    id: post.id,
    title: post.title,
    subtitle: post.subtitle,
    slug: post.slug,
    status: post.status,
    createdBy: post.createdBy,
    scheduledAt: post.scheduledAt?.toISOString() ?? null,
    publishedAt: post.publishedAt?.toISOString() ?? null,
    updatedAt: post.updatedAt.toISOString(),
    tags: post.tags.map(({ id, name, slug }) => ({ id, name, slug })),
    category: post.category
      ? { id: post.category.id, name: post.category.name, slug: post.category.slug }
      : null,
    cover: post.cover
      ? {
          id: post.cover.id,
          url: post.cover.url,
          width: post.cover.width,
          height: post.cover.height,
        }
      : null,
  };
}

const approvalShape = z.object({
  id: z.string(),
  kind: z.string(),
  status: z.enum(["waiting", "approved", "rejected", "expired"]),
  targetId: z.string(),
  title: z.string(),
  scheduledFor: z.string().nullable(),
  createdAt: z.string(),
  decidedAt: z.string().nullable(),
});

function approvalOut(approval: ApprovalRecord): z.infer<typeof approvalShape> {
  return {
    id: approval.id,
    kind: approval.kind,
    status: approval.status,
    targetId: approval.targetId,
    title: approval.title,
    scheduledFor: approval.scheduledFor?.toISOString() ?? null,
    createdAt: approval.createdAt.toISOString(),
    decidedAt: approval.decidedAt?.toISOString() ?? null,
  };
}

/** A result with both a line of text (for clients that read only text) and the structured data. */
function ok<T extends Record<string, unknown>>(text: string, data: T): CallToolResult {
  return { content: [{ type: "text", text }], structuredContent: data };
}

/** A refusal or a bad input, in words the agent can act on. Anything else says nothing about the cause. */
function fail(error: unknown): CallToolResult {
  const text =
    error instanceof CoreError
      ? `${error.message}${error.field ? ` (field: ${error.field})` : ""} [${error.code}]`
      : "Something went wrong on our side. Try again.";
  if (!(error instanceof CoreError)) console.error("MCP tool error:", (error as Error)?.name);
  return { isError: true, content: [{ type: "text", text }] };
}

/** Runs a tool body. A CoreError (which includes every scope refusal) becomes a tool error. */
async function guarded(work: () => Promise<CallToolResult>): Promise<CallToolResult> {
  try {
    return await work();
  } catch (error) {
    return fail(error);
  }
}

const bodyInput = {
  text: z
    .string()
    .max(200_000)
    .optional()
    .describe("Plain text. A blank line starts a new paragraph. Markdown is not parsed."),
  content: z
    .record(z.string(), z.unknown())
    .optional()
    .describe("The post as a Tiptap JSON document. Use this or text, not both."),
};

function bodyFrom(input: {
  text?: string | undefined;
  content?: Record<string, unknown> | undefined;
}) {
  if (input.text !== undefined && input.content !== undefined) {
    throw new CoreError("invalid_input", "Send text or content, not both.", "content");
  }
  if (input.text !== undefined) return textToDoc(input.text);
  return input.content;
}

/**
 * Builds the MCP server for one request. `actor` is the agent key that signed in. Every tool calls
 * `packages/core`, which checks the key's scope (and returns a refusal if it is missing), so this
 * door has no power the other doors do not have. No tool publishes, sends or deletes: the only way
 * toward a live post is `request_publish`, and the only way toward an email is `request_send`.
 * Both make an approval request for a person.
 */
export function createAltPressServer(
  db: Db,
  actor: Actor,
  /** The keys for Resend's settings. Asked for only when a tool needs them. */
  getKeyRing: () => KeyRing,
): McpServer {
  const server = new McpServer({ name: "altpress", version: "0.0.0" });

  server.registerTool(
    "search_posts",
    {
      title: "Search posts",
      description:
        "List posts, newest edit first. Filter by status and by words in the title or subtitle. Needs the posts:read scope.",
      inputSchema: z.object({
        query: z.string().max(500).optional(),
        status: z.enum(["draft", "scheduled", "published"]).optional(),
        limit: z.number().int().min(1).max(50).optional(),
        cursor: z.string().max(200).optional(),
      }),
      outputSchema: z.object({
        posts: z.array(postShape),
        nextCursor: z.string().nullable(),
      }),
      annotations: { readOnlyHint: true },
    },
    ({ query, status, limit, cursor }) =>
      guarded(async () => {
        const result = await listPosts(db, actor, { search: query, status, limit, cursor });
        const posts = result.items.map(postOut);
        return ok(`Found ${posts.length} post${posts.length === 1 ? "" : "s"}.`, {
          posts,
          nextCursor: result.nextCursor,
        });
      }),
  );

  server.registerTool(
    "get_post",
    {
      title: "Get a post",
      description: "One post as Markdown and as Tiptap JSON. Needs the posts:read scope.",
      inputSchema: z.object({ id: z.string().min(1).max(64) }),
      outputSchema: z.object({
        ...postFields,
        markdown: z.string(),
        content: z.unknown(),
      }),
      annotations: { readOnlyHint: true },
    },
    ({ id }) =>
      guarded(async () => {
        const post = await getPost(db, actor, id);
        const markdown = renderMarkdown(post.content);
        return ok(markdown || "(empty post)", {
          ...postOut(post),
          markdown,
          content: post.content,
        });
      }),
  );

  server.registerTool(
    "create_draft",
    {
      title: "Create a draft",
      description:
        "Make a new draft. It is never live: a person has to publish it. Send text (plain paragraphs) or content (Tiptap JSON). tags is a list of tag names (up to 5; new names make new tags). categoryId is the id of an existing category from list_categories. coverMediaId is the id of a picture from list_media. Needs the drafts:write scope. Send the same idempotencyKey to retry safely.",
      inputSchema: z.object({
        title: z.string().max(500),
        subtitle: z.string().max(1000).optional(),
        tags: z.array(z.string().max(200)).max(5).optional(),
        categoryId: z.string().max(64).nullable().optional(),
        coverMediaId: z.string().max(64).nullable().optional(),
        idempotencyKey: z.string().max(100).optional(),
        ...bodyInput,
      }),
      outputSchema: z.object({ created: z.boolean(), post: postShape }),
    },
    (input) =>
      guarded(async () => {
        const { post, created } = await createDraft(db, actor, {
          title: input.title,
          subtitle: input.subtitle,
          content: bodyFrom(input),
          tags: input.tags,
          categoryId: input.categoryId,
          coverMediaId: input.coverMediaId,
          idempotencyKey: input.idempotencyKey,
        });
        return ok(created ? `Made the draft ${post.id}.` : `The draft ${post.id} already exists.`, {
          created,
          post: postOut(post),
        });
      }),
  );

  server.registerTool(
    "update_draft",
    {
      title: "Update a draft",
      description:
        "Change the title, subtitle, text, tags, category or cover picture of a draft that this key made. A live, scheduled or person-made post is refused. tags is the complete list of tag names (up to 5) and replaces the tags now on the draft; new names make new tags. categoryId is the id of an existing category from list_categories, or null for no category. coverMediaId is the id of a picture from list_media, or null to take the cover off. The author cannot be set by a key. Needs the drafts:write scope.",
      inputSchema: z.object({
        id: z.string().min(1).max(64),
        title: z.string().max(500).optional(),
        subtitle: z.string().max(1000).optional(),
        tags: z.array(z.string().max(200)).max(5).optional(),
        categoryId: z.string().max(64).nullable().optional(),
        coverMediaId: z.string().max(64).nullable().optional(),
        ...bodyInput,
      }),
      outputSchema: z.object({ post: postShape }),
    },
    (input) =>
      guarded(async () => {
        const post = await updatePost(db, actor, input.id, {
          title: input.title,
          subtitle: input.subtitle,
          content: bodyFrom(input),
          tags: input.tags,
          categoryId: input.categoryId,
          coverMediaId: input.coverMediaId,
        });
        return ok(`Updated the draft ${post.id}.`, { post: postOut(post) });
      }),
  );

  server.registerTool(
    "request_publish",
    {
      title: "Ask to publish a draft",
      description:
        "Ask the owner to publish a draft, now or at a time (scheduledAt, ISO 8601, in the future, within a year). Nothing goes live: a person must approve in the dashboard first. Needs the publish:request scope.",
      inputSchema: z.object({
        id: z.string().min(1).max(64),
        scheduledAt: z.string().max(40).optional(),
      }),
      outputSchema: z.object({
        status: z.literal("waiting_for_owner"),
        approvalId: z.string(),
        scheduledFor: z.string().nullable(),
      }),
    },
    ({ id, scheduledAt }) =>
      guarded(async () => {
        const result = await publishPost(db, actor, id, { scheduledAt });
        // A key can only ever get a request. Any other answer would mean the gate was skipped.
        if (result.outcome !== "waiting") {
          throw new CoreError("not_allowed", "You do not have permission to do this.");
        }
        return ok("Waiting for the owner to approve. Nothing is live yet.", {
          status: "waiting_for_owner" as const,
          approvalId: result.approval.id,
          scheduledFor: result.approval.scheduledFor?.toISOString() ?? null,
        });
      }),
  );

  server.registerTool(
    "request_send",
    {
      title: "Ask to email a post to the readers",
      description:
        "Ask the owner to email a live post to the confirmed readers, now or at a time (scheduledAt, ISO 8601, in the future, within a year). Every email goes to one topic: name it with topicId, or leave it out when the site has only one topic. Nothing is sent: a person must approve in the dashboard first. A post is emailed once. Needs the send:request scope, which a connected app can never be given.",
      inputSchema: z.object({
        postId: z.string().min(1).max(64),
        scheduledAt: z.string().max(40).optional(),
        topicId: z.string().min(1).max(64).optional(),
      }),
      outputSchema: z.object({
        status: z.literal("waiting_for_owner"),
        approvalId: z.string(),
        scheduledFor: z.string().nullable(),
      }),
    },
    ({ postId, scheduledAt, topicId }) =>
      guarded(async () => {
        const result = await sendIssue(db, getKeyRing(), actor, postId, { scheduledAt, topicId });
        // A key can only ever get a request. Any other answer would mean the gate was skipped.
        if (result.outcome !== "waiting") {
          throw new CoreError("not_allowed", "You do not have permission to do this.");
        }
        return ok("Waiting for the owner to approve. Nothing is sent yet.", {
          status: "waiting_for_owner" as const,
          approvalId: result.approval.id,
          scheduledFor: result.approval.scheduledFor?.toISOString() ?? null,
        });
      }),
  );

  server.registerTool(
    "list_approvals",
    {
      title: "List my approval requests",
      description:
        "The approval requests this key made, newest first. Needs the approvals:read scope.",
      inputSchema: z.object({
        status: z.enum(["waiting", "approved", "rejected", "all"]).optional(),
        limit: z.number().int().min(1).max(50).optional(),
        cursor: z.string().max(200).optional(),
      }),
      outputSchema: z.object({
        approvals: z.array(approvalShape),
        nextCursor: z.string().nullable(),
        waiting: z.number(),
      }),
      annotations: { readOnlyHint: true },
    },
    ({ status, limit, cursor }) =>
      guarded(async () => {
        const result = await listApprovals(db, actor, { status, limit, cursor });
        return ok(`${result.counts.waiting} waiting.`, {
          approvals: result.items.map(approvalOut),
          nextCursor: result.nextCursor,
          waiting: result.counts.waiting,
        });
      }),
  );

  const labelListShape = z.object({
    id: z.string(),
    name: z.string(),
    slug: z.string(),
    postCount: z.number(),
  });

  server.registerTool(
    "list_tags",
    {
      title: "List tags",
      description:
        "All tags by name, with how many live posts have each. Use the names with update_draft. Needs the posts:read scope.",
      inputSchema: z.object({}),
      outputSchema: z.object({ tags: z.array(labelListShape) }),
      annotations: { readOnlyHint: true },
    },
    () =>
      guarded(async () => {
        const found = await listTags(db, actor);
        const tags = found.map(({ id, name, slug, postCount }) => ({ id, name, slug, postCount }));
        return ok(`Found ${tags.length} tag${tags.length === 1 ? "" : "s"}.`, { tags });
      }),
  );

  server.registerTool(
    "list_categories",
    {
      title: "List categories",
      description:
        "All categories by name, with how many live posts are in each. Use an id with update_draft. A key cannot make, rename or delete a category. Needs the posts:read scope.",
      inputSchema: z.object({}),
      outputSchema: z.object({ categories: z.array(labelListShape) }),
      annotations: { readOnlyHint: true },
    },
    () =>
      guarded(async () => {
        const found = await listCategories(db, actor);
        const categories = found.map(({ id, name, slug, postCount }) => ({
          id,
          name,
          slug,
          postCount,
        }));
        return ok(`Found ${categories.length} categor${categories.length === 1 ? "y" : "ies"}.`, {
          categories,
        });
      }),
  );

  server.registerTool(
    "list_subscribers_count",
    {
      title: "Count subscribers",
      description:
        "How many people have each status (pending, confirmed, unsubscribed, bounced, complained) and the total. Numbers only: no address and no name. Needs the subscribers:count scope.",
      inputSchema: z.object({}),
      outputSchema: z.object({
        total: z.number(),
        byStatus: z.object({
          pending: z.number(),
          confirmed: z.number(),
          unsubscribed: z.number(),
          bounced: z.number(),
          complained: z.number(),
        }),
      }),
      annotations: { readOnlyHint: true },
    },
    () =>
      guarded(async () => {
        const { total, byStatus } = await countSubscriberStatuses(db, actor);
        return ok(`${total} ${total === 1 ? "person" : "people"} in all.`, { total, byStatus });
      }),
  );

  server.registerTool(
    "list_media",
    {
      title: "List pictures",
      description:
        "The uploaded pictures, newest first, a page at a time. Use an id as coverMediaId in update_draft. A key cannot upload here. Needs the media:write scope.",
      inputSchema: z.object({
        limit: z.number().int().min(1).max(100).optional(),
        cursor: z.string().max(200).optional(),
      }),
      outputSchema: z.object({
        pictures: z.array(
          z.object({
            id: z.string(),
            url: z.string(),
            filename: z.string(),
            contentType: z.string(),
            size: z.number(),
            width: z.number(),
            height: z.number(),
          }),
        ),
        nextCursor: z.string().nullable(),
      }),
      annotations: { readOnlyHint: true },
    },
    ({ limit, cursor }) =>
      guarded(async () => {
        const { items, nextCursor } = await listMedia(db, actor, { limit, cursor });
        const pictures = items.map(({ id, url, filename, contentType, size, width, height }) => ({
          id,
          url,
          filename,
          contentType,
          size,
          width,
          height,
        }));
        return ok(`Found ${pictures.length} picture${pictures.length === 1 ? "" : "s"}.`, {
          pictures,
          nextCursor,
        });
      }),
  );

  return server;
}
