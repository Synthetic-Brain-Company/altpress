import { and, type Db, desc, eq, isNull, posts, postTags, sql, tags } from "@altpress/db";
import { CoreError } from "./errors";
import { tagsForPosts } from "./tags";

const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 100;
const MAX_SLUG_LENGTH = 100;

/** What a reader may see of a live post. Nothing here says who wrote it or how it was made. */
export interface PublicPostSummary {
  id: string;
  title: string;
  subtitle: string;
  slug: string;
  /** At most 5. Only what a reader needs: the name and the address part. */
  tags: { name: string; slug: string }[];
  publishedAt: Date;
}

export interface PublicPost extends PublicPostSummary {
  /** Tiptap JSON. The reader site turns it into HTML. It is never sent as HTML. */
  content: unknown;
}

// Only a published, not deleted row is ever shown. A draft, a scheduled post and a deleted post
// look the same as a post that never existed.
const LIVE = and(eq(posts.status, "published"), isNull(posts.deletedAt));

function parseContent(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return { type: "doc", content: [] };
  }
}

function toSummary(
  row: typeof posts.$inferSelect,
  tagged: Map<string, { name: string; slug: string }[]>,
): PublicPostSummary {
  return {
    id: row.id,
    title: row.title,
    subtitle: row.subtitle,
    slug: row.slug,
    tags: tagged.get(row.id) ?? [],
    // A published row always has the time. Its creation time is the fallback for a broken row.
    publishedAt: row.publishedAt ?? row.createdAt,
  };
}

function encodeCursor(at: Date, id: string): string {
  return btoa(`${at.getTime()}:${id}`).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function decodeCursor(cursor: string): { at: number; id: string } {
  try {
    const text = atob(cursor.replace(/-/g, "+").replace(/_/g, "/"));
    const match = /^(\d{1,15}):([0-9A-Za-z_]+)$/.exec(text);
    if (match) return { at: Number(match[1]), id: match[2] as string };
  } catch {
    // Falls through to the refusal below.
  }
  throw new CoreError("invalid_input", "This page link is not valid.", "cursor");
}

/** The tags of these posts, as a reader sees them (name and address only). */
async function publicTags(db: Db, rows: (typeof posts.$inferSelect)[]) {
  const found = await tagsForPosts(
    db,
    rows.map((row) => row.id),
  );
  const result = new Map<string, { name: string; slug: string }[]>();
  for (const [id, list] of found)
    result.set(
      id,
      list.map(({ name, slug }) => ({ name, slug })),
    );
  return result;
}

/**
 * The live posts (not pages), newest first, a page at a time. For the home page, the tag pages
 * (`tag` is the tag's address part) and llms.txt.
 */
export async function listPublishedPosts(
  db: Db,
  options: { cursor?: string; limit?: number; tag?: string } = {},
): Promise<{ items: PublicPostSummary[]; nextCursor: string | null }> {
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
        LIVE,
        eq(posts.kind, "post"),
        options.tag === undefined
          ? undefined
          : sql`exists (select 1 from ${postTags} join ${tags} on ${tags.id} = ${postTags.tagId} where ${postTags.postId} = ${posts.id} and ${tags.slug} = ${options.tag.slice(0, MAX_SLUG_LENGTH)})`,
        after
          ? sql`(${posts.publishedAt} < ${after.at} or (${posts.publishedAt} = ${after.at} and ${posts.id} < ${after.id}))`
          : undefined,
      ),
    )
    .orderBy(desc(posts.publishedAt), desc(posts.id))
    .limit(limit + 1);
  const page = rows.slice(0, limit);
  const tagged = await publicTags(db, page);
  const items = page.map((row) => toSummary(row, tagged));
  const last = items[items.length - 1];
  return {
    items,
    nextCursor: rows.length > limit && last ? encodeCursor(last.publishedAt, last.id) : null,
  };
}

/** One live post or page by its slug, or null. */
export async function getPublishedPost(db: Db, slug: string): Promise<PublicPost | null> {
  if (typeof slug !== "string" || slug.length === 0 || slug.length > MAX_SLUG_LENGTH) return null;
  const [row] = await db
    .select()
    .from(posts)
    .where(and(LIVE, eq(posts.slug, slug)))
    .limit(1);
  if (!row) return null;
  return { ...toSummary(row, await publicTags(db, [row])), content: parseContent(row.content) };
}

/** The newest live posts with their text, for the RSS feed. At most 50, so the feed stays small. */
export async function listPublishedWithContent(db: Db, limit = 20): Promise<PublicPost[]> {
  const rows = await db
    .select()
    .from(posts)
    .where(and(LIVE, eq(posts.kind, "post")))
    .orderBy(desc(posts.publishedAt), desc(posts.id))
    .limit(Math.min(Math.max(Math.trunc(limit), 1), 50));
  const tagged = await publicTags(db, rows);
  return rows.map((row) => ({ ...toSummary(row, tagged), content: parseContent(row.content) }));
}
