import {
  activityEntries,
  and,
  categories,
  type Db,
  desc,
  eq,
  isNotNull,
  isNull,
  media,
  POST_STATUSES,
  type PostStatus,
  posts,
  postTags,
  sql,
  tags,
  user,
} from "@altpress/db";
import { generateId } from "@altpress/ids";
import { activityInsert } from "./activity";
import { type ApprovalRecord, cancelWaiting, gate } from "./approvals";
import { type CategoryRecord, checkedCategoryId, checkedCategoryName } from "./categories";
import { bumpContentVersion, contentVersionBump } from "./content-version";
import { decodeCursor, encodeCursor } from "./cursor";
import { CoreError } from "./errors";
import { type Actor, assertAllowed, decide } from "./permissions";
import { loadExtras, type PostAuthor, type PostCover } from "./post-extras";
import { applyPublish, applySchedule, checkedScheduleTime } from "./publish";
import { keepSearchFresh } from "./search";
import { checkedTagName, checkedTags, type TagRecord, tagStatements, tagsForPosts } from "./tags";
import { purgeTime } from "./trash";

const DEFAULT_PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 100;
const MAX_TITLE_LENGTH = 200;
const MAX_SUBTITLE_LENGTH = 300;
const MAX_CONTENT_LENGTH = 1_000_000;
const MAX_SEARCH_LENGTH = 100;
const MAX_SLUG_LENGTH = 60;
const MAX_SEO_TITLE_LENGTH = 120;
const MAX_SEO_DESCRIPTION_LENGTH = 320;
const MAX_EMAIL_SUBJECT_LENGTH = 150;
const MAX_EMAIL_PREVIEW_LENGTH = 200;
const SLUG_FORMAT = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MAX_IDEMPOTENCY_KEY_LENGTH = 200;
// biome-ignore lint/suspicious/noControlCharactersInRegex: this is the check for them.
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/;

/** What the dashboard and the API may show about a post. The text is not here. */
export interface PostSummary {
  id: string;
  kind: "post" | "page";
  title: string;
  subtitle: string;
  slug: string;
  status: PostStatus;
  delivery: "none" | "web" | "email" | "both";
  /** `agent` when a key made the draft, so the list can say "Agent draft". */
  createdBy: "person" | "agent";
  /** True for a sample post or page that setup installed (D-151). The list shows a "Sample" badge. */
  isSample: boolean;
  /** What search engines and link previews show as the title. Empty means the post title. */
  seoTitle: string;
  /** The same for the description. Empty means the start of the text. */
  seoDescription: string;
  /** The email subject line. Empty uses the title. */
  emailSubject: string;
  /** The email preview text. Empty uses the start of the post. */
  emailPreview: string;
  /** At most 5, in the order the writer gave them. */
  tags: TagRecord[];
  cover: PostCover | null;
  /** The post's one category, or null. */
  category: CategoryRecord | null;
  /** The person shown as the author on the reader site, or null for no name. */
  author: PostAuthor | null;
  scheduledAt: Date | null;
  publishedAt: Date | null;
  /** The date an imported post had on its old site. It becomes `publishedAt` when the post goes live. */
  originalPublishedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface NewDraft {
  title: string;
  subtitle?: string;
  /** Tiptap JSON. An empty document if left out. */
  content?: unknown;
  /** Tag names, at most 5. New names make new tags. */
  tags?: unknown;
  /** A `categories` ID, or null for none. */
  categoryId?: string | null;
  /** A `media` ID for the cover picture, or null for none. */
  coverMediaId?: string | null;
  /** A retry with the same value gives back the first draft. */
  idempotencyKey?: string;
  /** The address the post should have, if it is free. An import keeps the old one. Defaults to the title. */
  slug?: string;
  /** The date the post had on its old site. Only an import sets it (`importDraft`). */
  originalPublishedAt?: Date | null;
  /** `page` for an About or Contact page. Only an import sets it (`importDraft`). Defaults to `post`. */
  kind?: "post" | "page";
  /** The agent that wrote the draft, so the list says "Agent draft". Only the Newsletter agent sets it (`saveNewsletterDraft`). A route never passes it on. */
  madeByAgent?: "newsletter";
}

export type PostCounts = Record<"all" | PostStatus, number>;

type Extras = Awaited<ReturnType<typeof loadExtras>>;

function toSummary(row: typeof posts.$inferSelect, tags: TagRecord[], extras: Extras): PostSummary {
  return {
    id: row.id,
    kind: row.kind,
    title: row.title,
    subtitle: row.subtitle,
    slug: row.slug,
    status: row.status,
    delivery: row.delivery,
    createdBy: row.createdByType === "agent_key" || row.madeByAgent !== "" ? "agent" : "person",
    isSample: row.isSample,
    seoTitle: row.seoTitle,
    seoDescription: row.seoDescription,
    emailSubject: row.emailSubject,
    emailPreview: row.emailPreview,
    tags,
    cover: extras.coverOf(row),
    category: extras.categoryOf(row),
    author: extras.authorOf(row),
    scheduledAt: row.scheduledAt,
    publishedAt: row.publishedAt,
    originalPublishedAt: row.originalPublishedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function takenError(): CoreError {
  return new CoreError("conflict", "Another post already uses this address. Pick another.", "slug");
}

async function slugTaken(db: Db, slug: string, exceptId: string): Promise<boolean> {
  const [other] = await db
    .select({ id: posts.id })
    .from(posts)
    .where(and(eq(posts.slug, slug), sql`${posts.id} <> ${exceptId}`))
    .limit(1);
  return Boolean(other);
}

/**
 * A new address: lower case letters and numbers with single dashes. It cannot be one the site
 * uses, or one another post has (a deleted post keeps its address). A live post keeps its address,
 * so links to it keep working.
 */
async function checkedSlug(
  db: Db,
  row: typeof posts.$inferSelect,
  value: unknown,
): Promise<string> {
  if (typeof value !== "string") throw invalid("The address must be text.", "slug");
  const slug = value.trim();
  if (slug.length === 0 || slug.length > MAX_SLUG_LENGTH || !SLUG_FORMAT.test(slug)) {
    throw invalid(
      `An address can use lower case letters, numbers and single dashes, up to ${MAX_SLUG_LENGTH} characters.`,
      "slug",
    );
  }
  if (slug === row.slug) return slug;
  if (row.status === "published") {
    throw new CoreError(
      "conflict",
      "A live post keeps its address, so links to it keep working. Take the post down to change it.",
      "slug",
    );
  }
  if (RESERVED_SLUGS.has(slug)) throw invalid("The site uses this address. Pick another.", "slug");
  if (await slugTaken(db, slug, row.id)) throw takenError();
  return slug;
}

/** A cover picture must be one that was uploaded. Null takes the cover off. */
async function checkedCover(db: Db, value: unknown): Promise<string | null> {
  if (value === null) return null;
  if (typeof value !== "string" || !/^med_[0-9A-Za-z]{24}$/.test(value)) {
    throw invalid("The cover must be a picture you uploaded.", "coverMediaId");
  }
  const [found] = await db.select({ id: media.id }).from(media).where(eq(media.id, value)).limit(1);
  if (!found) throw invalid("This picture was not found. Upload it again.", "coverMediaId");
  return value;
}

/**
 * The author is a person's decision, so a key can never set it. An Author may name only
 * themselves. The person must be staff (Owner, Editor or Author). Null shows no author.
 */
async function checkedAuthor(db: Db, actor: Actor, value: unknown): Promise<string | null> {
  if (actor.type !== "user") {
    throw new CoreError("not_allowed", "You do not have permission to do this.");
  }
  if (value === null) return null;
  if (typeof value !== "string" || value.length === 0 || value.length > 100) {
    throw invalid("The author must be a person on your team.", "authorId");
  }
  if (actor.role === "author" && value !== actor.id) {
    throw new CoreError("not_allowed", "You do not have permission to do this.");
  }
  const [person] = await db
    .select({ id: user.id, role: user.role })
    .from(user)
    .where(eq(user.id, value))
    .limit(1);
  if (!person || !["owner", "editor", "author"].includes(person.role)) {
    throw invalid("The author must be a person on your team.", "authorId");
  }
  return person.id;
}

/** One post's summary with its tags. A list asks for all its tags at once instead. */
async function summaryOf(db: Db, row: typeof posts.$inferSelect): Promise<PostSummary> {
  const [found, extras] = await Promise.all([tagsForPosts(db, [row.id]), loadExtras(db, [row])]);
  return toSummary(row, found.get(row.id) ?? [], extras);
}

function invalid(message: string, field: string): CoreError {
  return new CoreError("invalid_input", message, field);
}

function checkedText(value: unknown, field: string, max: number, required: boolean): string {
  if (typeof value !== "string") throw invalid(`The ${field} must be text.`, field);
  const text = value.trim();
  if (required && text.length === 0) throw invalid(`Write a ${field}.`, field);
  if (text.length > max) throw invalid(`The ${field} can be at most ${max} characters.`, field);
  if (CONTROL_CHARACTERS.test(text)) {
    throw invalid(`The ${field} cannot hold control characters.`, field);
  }
  return text;
}

/** A post's text must be a Tiptap document: an object with type "doc". Its size is capped. */
function checkedContent(content: unknown): string {
  const doc = content === undefined ? { type: "doc", content: [] } : content;
  if (
    typeof doc !== "object" ||
    doc === null ||
    Array.isArray(doc) ||
    (doc as { type?: unknown }).type !== "doc"
  ) {
    throw invalid("The content must be a Tiptap document.", "content");
  }
  const json = JSON.stringify(doc);
  if (json.length > MAX_CONTENT_LENGTH) throw invalid("The content is too long.", "content");
  return json;
}

function slugFrom(title: string): string {
  const slug = title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, MAX_SLUG_LENGTH)
    .replace(/-+$/g, "");
  return slug || "post";
}

// Addresses that the Worker or the site already uses. A post never gets one of these as its slug.
const RESERVED_SLUGS = new Set([
  "admin",
  "api",
  "auth",
  "mcp",
  "media",
  "authorize",
  "oauth",
  "webhooks",
  "rss",
  "sitemap",
  "robots",
  "favicon",
  "llms",
  "search",
]);

/** `exceptId`: a post that is being renamed does not count as taking its own address. */
async function freeSlug(db: Db, title: string, exceptId?: string): Promise<string> {
  const base = slugFrom(title);
  for (let attempt = 1; attempt <= 5; attempt++) {
    const candidate = attempt === 1 ? base : `${base}-${attempt}`;
    if (RESERVED_SLUGS.has(candidate)) continue;
    const taken = await db
      .select({ id: posts.id })
      .from(posts)
      .where(
        exceptId
          ? and(eq(posts.slug, candidate), sql`${posts.id} <> ${exceptId}`)
          : eq(posts.slug, candidate),
      )
      .limit(1);
    if (taken.length === 0) return candidate;
  }
  return `${base}-${generateId("pst").slice(4, 10).toLowerCase()}`;
}

/**
 * True when the address of this post was made from its title and nobody chose it: the post is a
 * draft that was never live (a link to a post that was live must keep working, even after it was
 * taken down), and the address is the title's address, with the number or the short code that
 * `freeSlug` adds when it is taken (D-156).
 */
async function addressFollowsTitle(db: Db, row: typeof posts.$inferSelect): Promise<boolean> {
  if (row.status !== "draft" || row.publishedAt) return false;
  const base = slugFrom(row.title);
  const made =
    row.slug === base ||
    (row.slug.startsWith(`${base}-`) && /^(\d|[a-z0-9]{6})$/.test(row.slug.slice(base.length + 1)));
  if (!made) return false;
  // Taking a post down clears its publish time, so the activity log says if it was ever live.
  const wasLive = await db
    .select({ id: activityEntries.id })
    .from(activityEntries)
    .where(
      and(
        eq(activityEntries.action, "post.published"),
        eq(activityEntries.targetType, "post"),
        eq(activityEntries.targetId, row.id),
      ),
    )
    .limit(1);
  return wasLive.length === 0;
}

async function findByKey(db: Db, actor: Actor, key: string) {
  if (actor.type === "system") return null;
  const rows = await db
    .select()
    .from(posts)
    .where(and(eq(posts.createdById, actor.id), eq(posts.idempotencyKey, key)))
    .limit(1);
  return rows[0] ?? null;
}

/** The ID of the draft this actor made with an `Idempotency-Key`, or null. */
export async function findDraftIdByKey(db: Db, actor: Actor, key: string): Promise<string | null> {
  return (await findByKey(db, actor, key))?.id ?? null;
}

/**
 * Makes a draft. Nothing here can publish or send: a new post is always a draft with delivery "none".
 * `created` is false when an `Idempotency-Key` gave back a draft that was made before.
 */
export async function createDraft(
  db: Db,
  actor: Actor,
  input: NewDraft,
): Promise<{ post: PostSummary; created: boolean }> {
  assertAllowed(actor, "drafts.write", { resource: "new" });
  if (actor.type === "system")
    throw new CoreError("not_allowed", "You do not have permission to do this.");

  const title = checkedText(input.title, "title", MAX_TITLE_LENGTH, true);
  const subtitle = checkedText(input.subtitle ?? "", "subtitle", MAX_SUBTITLE_LENGTH, false);
  const content = checkedContent(input.content);
  const wantedTags = input.tags === undefined ? [] : checkedTags(input.tags);
  const categoryId =
    input.categoryId === undefined ? null : await checkedCategoryId(db, input.categoryId);
  const coverMediaId =
    input.coverMediaId === undefined ? null : await checkedCover(db, input.coverMediaId);
  let key: string | null = null;
  if (input.idempotencyKey !== undefined) {
    key = checkedText(input.idempotencyKey, "Idempotency-Key", MAX_IDEMPOTENCY_KEY_LENGTH, true);
    const earlier = await findByKey(db, actor, key);
    if (earlier) return { post: await summaryOf(db, earlier), created: false };
  }

  const id = generateId("pst");
  const slug = await freeSlug(db, input.slug === undefined ? title : input.slug || title);
  const insert = db.insert(posts).values({
    id,
    title,
    subtitle,
    slug,
    content,
    categoryId,
    coverMediaId,
    originalPublishedAt: input.originalPublishedAt ?? null,
    kind: input.kind ?? "post",
    madeByAgent: input.madeByAgent ?? "",
    createdByType: actor.type,
    createdById: actor.id,
    idempotencyKey: key,
  });
  try {
    await db.batch([
      insert,
      ...(await tagStatements(db, actor, id, wantedTags)),
      activityInsert(db, actor, { action: "post.draft_created", targetType: "post", targetId: id }),
    ]);
  } catch (error) {
    // Two requests with one Idempotency-Key at once: the second finds the first.
    const earlier = key ? await findByKey(db, actor, key) : null;
    if (earlier) return { post: await summaryOf(db, earlier), created: false };
    throw error;
  }
  const rows = await db.select().from(posts).where(eq(posts.id, id)).limit(1);
  const row = rows[0];
  if (!row) throw new Error("The draft was not saved.");
  return { post: await summaryOf(db, row), created: true };
}

/** What this actor may see: an author sees only their own posts. Deleted posts are never shown. */
function visibleTo(actor: Actor) {
  const own =
    actor.type === "user" && actor.role === "author" ? eq(posts.createdById, actor.id) : undefined;
  return and(isNull(posts.deletedAt), own);
}

/** Lists posts, newest edit first, a page at a time. */
export async function listPosts(
  db: Db,
  actor: Actor,
  options: {
    status?: string;
    search?: string;
    tag?: string;
    category?: string;
    cursor?: string;
    limit?: number;
  } = {},
): Promise<{
  items: PostSummary[];
  nextCursor: string | null;
  counts: PostCounts;
  /** The same counts for the sample rows only (D-151), so the Home numbers can leave them out. */
  sampleCounts: PostCounts;
}> {
  assertAllowed(actor, "posts.read");
  const limit = Math.min(
    Math.max(Math.trunc(options.limit ?? DEFAULT_PAGE_SIZE), 1),
    MAX_PAGE_SIZE,
  );

  let status: PostStatus | undefined;
  if (options.status !== undefined) {
    status = POST_STATUSES.find((value) => value === options.status);
    if (!status) throw invalid("The status must be draft, scheduled or published.", "status");
  }
  const search = options.search?.trim() ?? "";
  if (search.length > MAX_SEARCH_LENGTH) {
    throw invalid(`The search can be at most ${MAX_SEARCH_LENGTH} characters.`, "q");
  }
  const after = options.cursor ? decodeCursor(options.cursor) : null;
  const tag = options.tag === undefined ? null : checkedTagName(options.tag, "tag").slug;
  const category =
    options.category === undefined ? null : checkedCategoryName(options.category, "category").slug;

  const visible = visibleTo(actor);
  // % and _ in the search are plain letters, not wildcards.
  const like = `%${search.replace(/[\\%_]/g, "\\$&")}%`;
  const where = and(
    visible,
    status ? eq(posts.status, status) : undefined,
    search
      ? sql`(${posts.title} like ${like} escape '\\' or ${posts.subtitle} like ${like} escape '\\')`
      : undefined,
    tag
      ? sql`exists (select 1 from ${postTags} join ${tags} on ${tags.id} = ${postTags.tagId} where ${postTags.postId} = ${posts.id} and ${tags.slug} = ${tag})`
      : undefined,
    category
      ? sql`exists (select 1 from ${categories} where ${categories.id} = ${posts.categoryId} and ${categories.slug} = ${category})`
      : undefined,
    after
      ? sql`(${posts.updatedAt} < ${after.at} or (${posts.updatedAt} = ${after.at} and ${posts.id} < ${after.id}))`
      : undefined,
  );

  const [rows, grouped] = await Promise.all([
    db
      .select()
      .from(posts)
      .where(where)
      .orderBy(desc(posts.updatedAt), desc(posts.id))
      .limit(limit + 1),
    db
      .select({
        status: posts.status,
        total: sql<number>`count(*)`,
        samples: sql<number>`coalesce(sum(${posts.isSample}), 0)`,
      })
      .from(posts)
      .where(visible)
      .groupBy(posts.status),
  ]);

  const counts: PostCounts = { all: 0, draft: 0, scheduled: 0, published: 0 };
  const sampleCounts: PostCounts = { all: 0, draft: 0, scheduled: 0, published: 0 };
  for (const group of grouped) {
    counts[group.status] = Number(group.total);
    counts.all += Number(group.total);
    sampleCounts[group.status] = Number(group.samples);
    sampleCounts.all += Number(group.samples);
  }
  const page = rows.slice(0, limit);
  const [tagged, extras] = await Promise.all([
    tagsForPosts(
      db,
      page.map((row) => row.id),
    ),
    loadExtras(db, page),
  ]);
  const items = page.map((row) => toSummary(row, tagged.get(row.id) ?? [], extras));
  const last = items[items.length - 1];
  return {
    items,
    nextCursor: rows.length > limit && last ? encodeCursor(last.updatedAt, last.id) : null,
    counts,
    sampleCounts,
  };
}

/** One post with its text (Tiptap JSON). A post this actor may not see is "not found". */
export interface PostDetail extends PostSummary {
  content: unknown;
}

async function visiblePost(db: Db, actor: Actor, id: string) {
  const [row] = await db
    .select()
    .from(posts)
    .where(and(eq(posts.id, id), visibleTo(actor)))
    .limit(1);
  if (!row) throw new CoreError("not_found", "No post has this ID.");
  return row;
}

function parseContent(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return { type: "doc", content: [] };
  }
}

export async function getPost(db: Db, actor: Actor, id: string): Promise<PostDetail> {
  assertAllowed(actor, "posts.read");
  const row = await visiblePost(db, actor, id);
  return { ...(await summaryOf(db, row)), content: parseContent(row.content) };
}

const PREVIEW_LENGTH = 1500;

/** The plain words of a Tiptap document, so a person can read what they approve. Never HTML. */
function plainText(node: unknown, parts: string[] = []): string {
  if (typeof node !== "object" || node === null || parts.join(" ").length > PREVIEW_LENGTH) {
    return parts.join(" ");
  }
  const { text, content } = node as { text?: unknown; content?: unknown };
  if (typeof text === "string") parts.push(text);
  if (Array.isArray(content)) for (const child of content) plainText(child, parts);
  return parts.join(" ");
}

/** What a person reads before they approve: the subtitle and the first words. Plain text, never HTML. */
export function postPreview(row: { subtitle: string; content: string }): string {
  return [row.subtitle, plainText(parseContent(row.content))]
    .filter((part) => part !== "")
    .join("\n\n")
    .slice(0, PREVIEW_LENGTH);
}

export type PublishResult =
  | { outcome: "published"; post: PostSummary }
  | { outcome: "scheduled"; post: PostSummary }
  | { outcome: "waiting"; approval: ApprovalRecord };

/**
 * Asks to make a post live. The approval gate decides:
 * - an Owner or Editor (or an Author, if the owner allows it, for their own post): live at once.
 * - a key with `publish:request`: nothing changes. A request waits for a person.
 * Publishing a post that is already live changes nothing.
 */
export async function publishPost(
  db: Db,
  actor: Actor,
  id: string,
  options: { authorsMayPublish?: boolean; scheduledAt?: unknown } = {},
): Promise<PublishResult> {
  // Someone who could never publish, even in the best case, learns nothing about the post.
  if (decide(actor, "posts.publish", { resource: "own", authorsMayPublish: true }) === "deny") {
    throw new CoreError("not_allowed", "You do not have permission to do this.");
  }
  const row = await visiblePost(db, actor, id);
  const at = options.scheduledAt === undefined ? null : checkedScheduleTime(options.scheduledAt);
  if (at && row.status === "published") {
    throw new CoreError("conflict", "This post is already published.");
  }
  const own = actor.type === "user" && row.createdById === actor.id;
  const outcome = await gate(
    db,
    actor,
    "posts.publish",
    {
      targetType: "post",
      targetId: row.id,
      title: row.title,
      willHappen: at
        ? `Publish "${row.title}" on your site on ${at.toUTCString()}.`
        : `Publish "${row.title}" on your site.`,
      preview: postPreview(row),
      scheduledFor: at ?? undefined,
    },
    { resource: own ? "own" : "other", authorsMayPublish: options.authorsMayPublish === true },
  );
  if (outcome.outcome === "waiting") return { outcome: "waiting", approval: outcome.approval };

  if (at) {
    await applySchedule(db, actor, row.id, at);
    return { outcome: "scheduled", post: await summaryOf(db, await visiblePost(db, actor, id)) };
  }
  await applyPublish(db, actor, row.id);
  return { outcome: "published", post: await summaryOf(db, await visiblePost(db, actor, id)) };
}

/** Cancels a schedule. The post goes back to a draft and nothing goes live. Owner or Editor only. */
export async function unschedulePost(db: Db, actor: Actor, id: string): Promise<PostSummary> {
  if (decide(actor, "posts.edit_any") !== "allow") {
    throw new CoreError("not_allowed", "You do not have permission to do this.");
  }
  const row = await visiblePost(db, actor, id);
  if (row.status !== "scheduled") {
    throw new CoreError("conflict", "This post is not scheduled.");
  }
  const changed = await db
    .update(posts)
    .set({ status: "draft", scheduledAt: null, updatedAt: new Date() })
    .where(and(eq(posts.id, id), eq(posts.status, "scheduled")))
    .returning({ id: posts.id });
  if (changed.length === 0) throw new CoreError("conflict", "This post is not scheduled.");
  await activityInsert(db, actor, {
    action: "post.unscheduled",
    targetType: "post",
    targetId: id,
  });
  return await summaryOf(db, await visiblePost(db, actor, id));
}

/** Takes a live post down. It goes back to a draft. Owner or Editor only. */
export async function unpublishPost(db: Db, actor: Actor, id: string): Promise<PostSummary> {
  if (decide(actor, "posts.edit_any") !== "allow") {
    throw new CoreError("not_allowed", "You do not have permission to do this.");
  }
  const row = await visiblePost(db, actor, id);
  if (row.status !== "published") {
    throw new CoreError("conflict", "This post is not published.");
  }
  const now = new Date();
  const changed = await db
    .update(posts)
    .set({ status: "draft", delivery: "none", publishedAt: null, updatedAt: now })
    .where(and(eq(posts.id, id), eq(posts.status, "published")))
    .returning({ id: posts.id });
  if (changed.length === 0) throw new CoreError("conflict", "This post is not published.");
  await activityInsert(db, actor, {
    action: "post.unpublished",
    targetType: "post",
    targetId: id,
  });
  await bumpContentVersion(db);
  await keepSearchFresh(db, id);
  return await summaryOf(db, await visiblePost(db, actor, id));
}

export interface PostChange {
  title?: string;
  subtitle?: string;
  /** Tiptap JSON. */
  content?: unknown;
  /** Tag names, at most 5. They replace the tags the post has now. An empty list removes them all. */
  tags?: unknown;
  /** A `media` ID, or null to remove the cover picture. */
  coverMediaId?: string | null;
  /** A staff member's ID, or null to show no author. */
  authorId?: string | null;
  /** A `categories` ID, or null to take the post out of its category. */
  categoryId?: string | null;
  /** The title for search engines and link previews. "" goes back to the post title. */
  seoTitle?: string;
  /** The description for search engines and link previews. "" goes back to the start of the text. */
  seoDescription?: string;
  /** The subject line of the email for this post. "" goes back to the post title. */
  emailSubject?: string;
  /** The preview text of the email. "" goes back to the start of the text. */
  emailPreview?: string;
  /** The post's address. A live post's address cannot change. */
  slug?: string;
}

/**
 * Edits a post. The address (slug) can change only while the post is not live, so links keep working.
 * - Owner and Editor: any post, live or not.
 * - An Author: their own drafts. A key with `drafts:write`: drafts that this same key made.
 *   Nobody but a person with the Owner or Editor role may change a live or scheduled post.
 * Any waiting request to publish this post is closed first, so a person never approves text
 * that has since changed.
 */
export async function updatePost(
  db: Db,
  actor: Actor,
  id: string,
  change: PostChange,
): Promise<PostSummary> {
  if (decide(actor, "drafts.write", { resource: "own" }) === "deny") {
    throw new CoreError("not_allowed", "You do not have permission to do this.");
  }
  const row = await visiblePost(db, actor, id);
  const isEditor = decide(actor, "posts.edit_any") === "allow";
  if (!isEditor) {
    const ownDraft =
      actor.type !== "system" && row.status === "draft" && row.createdById === actor.id;
    if (!ownDraft) throw new CoreError("not_allowed", "You do not have permission to do this.");
  }

  const set: Partial<typeof posts.$inferInsert> = {};
  const fields: string[] = [];
  if (change.title !== undefined) {
    set.title = checkedText(change.title, "title", MAX_TITLE_LENGTH, true);
    fields.push("title");
  }
  if (change.subtitle !== undefined) {
    set.subtitle = checkedText(change.subtitle, "subtitle", MAX_SUBTITLE_LENGTH, false);
    fields.push("subtitle");
  }
  if (change.content !== undefined) {
    set.content = checkedContent(change.content);
    fields.push("content");
  }
  const wantedTags = change.tags === undefined ? null : checkedTags(change.tags);
  if (wantedTags) fields.push("tags");
  if (change.coverMediaId !== undefined) {
    set.coverMediaId = await checkedCover(db, change.coverMediaId);
    fields.push("cover");
  }
  if (change.authorId !== undefined) {
    set.authorId = await checkedAuthor(db, actor, change.authorId);
    fields.push("author");
  }
  if (change.categoryId !== undefined) {
    set.categoryId = await checkedCategoryId(db, change.categoryId);
    fields.push("category");
  }
  if (change.seoTitle !== undefined) {
    set.seoTitle = checkedText(change.seoTitle, "seoTitle", MAX_SEO_TITLE_LENGTH, false);
    fields.push("seoTitle");
  }
  if (change.seoDescription !== undefined) {
    set.seoDescription = checkedText(
      change.seoDescription,
      "seoDescription",
      MAX_SEO_DESCRIPTION_LENGTH,
      false,
    );
    fields.push("seoDescription");
  }
  if (change.emailSubject !== undefined) {
    set.emailSubject = checkedText(
      change.emailSubject,
      "emailSubject",
      MAX_EMAIL_SUBJECT_LENGTH,
      false,
    );
    fields.push("emailSubject");
  }
  if (change.emailPreview !== undefined) {
    set.emailPreview = checkedText(
      change.emailPreview,
      "emailPreview",
      MAX_EMAIL_PREVIEW_LENGTH,
      false,
    );
    fields.push("emailPreview");
  }
  if (change.slug !== undefined) {
    set.slug = await checkedSlug(db, row, change.slug);
    fields.push("slug");
  } else if (
    set.title !== undefined &&
    set.title !== row.title &&
    (await addressFollowsTitle(db, row))
  ) {
    // The writer did not pick this address, so it follows the title.
    const next = await freeSlug(db, set.title, id);
    if (next !== row.slug) {
      set.slug = next;
      fields.push("slug");
    }
  }
  if (fields.length === 0) throw invalid("Send at least one field to change.", "title");

  const cancelled =
    (await cancelWaiting(db, "posts.publish", "post", id)) +
    (await cancelWaiting(db, "issues.send", "post", id));
  try {
    await db.batch([
      db
        .update(posts)
        .set({ ...set, updatedAt: new Date() })
        .where(and(eq(posts.id, id), isNull(posts.deletedAt))),
      ...(wantedTags ? await tagStatements(db, actor, id, wantedTags) : []),
      activityInsert(db, actor, {
        action: "post.updated",
        targetType: "post",
        targetId: id,
        details: { fields, cancelledRequests: cancelled },
      }),
      // Only a live post is on the reader site. A draft changes nothing there.
      ...(row.status === "published" ? [contentVersionBump(db)] : []),
    ]);
  } catch (error) {
    // Two posts asked for one address at the same moment: the database let only one win.
    if (set.slug && (await slugTaken(db, set.slug, id))) throw takenError();
    throw error;
  }
  // A live post is in the search index. Its title, text or tags may have changed.
  if (row.status === "published") await keepSearchFresh(db, id);
  return await summaryOf(db, await visiblePost(db, actor, id));
}

/**
 * Deletes a post. Only an Owner or Editor may. It is hidden at once (a soft delete: the row stays
 * with `deletedAt` set). A key can never delete. Waiting requests about the post are closed.
 */
export async function deletePost(db: Db, actor: Actor, id: string): Promise<void> {
  if (decide(actor, "posts.edit_any") !== "allow") {
    throw new CoreError("not_allowed", "You do not have permission to do this.");
  }
  const row = await visiblePost(db, actor, id);
  const cancelled =
    (await cancelWaiting(db, "posts.publish", "post", id)) +
    (await cancelWaiting(db, "issues.send", "post", id));
  const now = new Date();
  await db.batch([
    db
      .update(posts)
      .set({ deletedAt: now, updatedAt: now })
      .where(and(eq(posts.id, id), isNull(posts.deletedAt))),
    activityInsert(db, actor, {
      action: "post.deleted",
      targetType: "post",
      targetId: id,
      details: { status: row.status, cancelledRequests: cancelled },
    }),
    ...(row.status === "published" ? [contentVersionBump(db)] : []),
  ]);
  if (row.status === "published") await keepSearchFresh(db, id);
}

/** A post in the trash, with the day it goes for good. */
export interface TrashedPost extends PostSummary {
  deletedAt: Date;
  purgeAt: Date;
}

/** The posts in the trash, the most recently deleted first. Owner or Editor only. */
export async function listTrash(
  db: Db,
  actor: Actor,
  options: { cursor?: string; limit?: number } = {},
): Promise<{ items: TrashedPost[]; nextCursor: string | null }> {
  if (decide(actor, "posts.edit_any") !== "allow") {
    throw new CoreError("not_allowed", "You do not have permission to do this.");
  }
  const limit = Math.min(
    Math.max(Math.trunc(options.limit ?? DEFAULT_PAGE_SIZE), 1),
    MAX_PAGE_SIZE,
  );
  const after = options.cursor ? decodeCursor(options.cursor) : null;
  const rows = await db
    .select()
    .from(posts)
    .where(
      and(
        isNotNull(posts.deletedAt),
        after
          ? sql`(${posts.deletedAt} < ${after.at} or (${posts.deletedAt} = ${after.at} and ${posts.id} < ${after.id}))`
          : undefined,
      ),
    )
    .orderBy(desc(posts.deletedAt), desc(posts.id))
    .limit(limit + 1);
  const page = rows.slice(0, limit);
  const [tagged, extras] = await Promise.all([
    tagsForPosts(
      db,
      page.map((row) => row.id),
    ),
    loadExtras(db, page),
  ]);
  const items = page.flatMap((row) =>
    row.deletedAt
      ? [
          {
            ...toSummary(row, tagged.get(row.id) ?? [], extras),
            deletedAt: row.deletedAt,
            purgeAt: purgeTime(row.deletedAt),
          },
        ]
      : [],
  );
  const last = items[items.length - 1];
  return {
    items,
    nextCursor: rows.length > limit && last ? encodeCursor(last.deletedAt, last.id) : null,
  };
}

/**
 * Brings a deleted post back. Owner or Editor only, never a key. It comes back as a draft, even if
 * it was live: nothing goes live without a person choosing to publish it again. The address is
 * still its own (a deleted post keeps its address).
 */
export async function restorePost(db: Db, actor: Actor, id: string): Promise<PostSummary> {
  if (decide(actor, "posts.edit_any") !== "allow") {
    throw new CoreError("not_allowed", "You do not have permission to do this.");
  }
  const [row] = await db
    .select()
    .from(posts)
    .where(and(eq(posts.id, id), isNotNull(posts.deletedAt)))
    .limit(1);
  if (!row) throw new CoreError("not_found", "No post in the trash has this ID.");
  const changed = await db.batch([
    db
      .update(posts)
      .set({
        deletedAt: null,
        status: "draft",
        delivery: "none",
        publishedAt: null,
        scheduledAt: null,
        updatedAt: new Date(),
      })
      .where(and(eq(posts.id, id), isNotNull(posts.deletedAt)))
      .returning({ id: posts.id }),
  ]);
  if (changed[0].length === 0)
    throw new CoreError("not_found", "No post in the trash has this ID.");
  await activityInsert(db, actor, {
    action: "post.restored",
    targetType: "post",
    targetId: id,
    details: { wasStatus: row.status },
  });
  return await summaryOf(db, await visiblePost(db, actor, id));
}
