import {
  and,
  categories,
  type Db,
  desc,
  eq,
  isNull,
  posts,
  postTags,
  sql,
  tags,
} from "@altpress/db";
import { CoreError } from "./errors";
import { loadExtras } from "./post-extras";
import { searchMatch } from "./search";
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
  /** The one category, as a reader needs it, or null. */
  category: { name: string; slug: string } | null;
  /** For `<title>` and link previews. Empty means use the title. */
  seoTitle: string;
  /** For the description meta tag. Empty means use the start of the text. */
  seoDescription: string;
  /** The cover picture, as the reader needs it. */
  cover: { url: string; width: number; height: number } | null;
  /** The name of the author the writer chose, or null. Never an email or an ID. */
  author: { name: string } | null;
  publishedAt: Date;
}

export interface PublicPost extends PublicPostSummary {
  /** Tiptap JSON. The reader site turns it into HTML. It is never sent as HTML. */
  content: unknown;
  /** True for a sample post or page (D-151). Its page says `noindex`. Absent means false. */
  isSample?: boolean;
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
  extras: Awaited<ReturnType<typeof loadExtras>>,
): PublicPostSummary {
  const cover = extras.coverOf(row);
  const author = extras.authorOf(row);
  const category = extras.categoryOf(row);
  return {
    id: row.id,
    title: row.title,
    subtitle: row.subtitle,
    slug: row.slug,
    seoTitle: row.seoTitle,
    seoDescription: row.seoDescription,
    tags: tagged.get(row.id) ?? [],
    category: category ? { name: category.name, slug: category.slug } : null,
    cover: cover ? { url: cover.url, width: cover.width, height: cover.height } : null,
    author: author ? { name: author.name } : null,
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
 * (`tag` is the tag's address part), the category pages (`category` is the same for a category) and llms.txt.
 */
export async function listPublishedPosts(
  db: Db,
  options: {
    cursor?: string;
    limit?: number;
    tag?: string;
    category?: string;
    /** For the sitemap and llms.txt: leave out sample posts (D-151). The site's own pages keep them. */
    excludeSamples?: boolean;
  } = {},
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
        options.excludeSamples ? eq(posts.isSample, false) : undefined,
        options.tag === undefined
          ? undefined
          : sql`exists (select 1 from ${postTags} join ${tags} on ${tags.id} = ${postTags.tagId} where ${postTags.postId} = ${posts.id} and ${tags.slug} = ${options.tag.slice(0, MAX_SLUG_LENGTH)})`,
        options.category === undefined
          ? undefined
          : sql`exists (select 1 from ${categories} where ${categories.id} = ${posts.categoryId} and ${categories.slug} = ${options.category.slice(0, MAX_SLUG_LENGTH)})`,
        after
          ? sql`(${posts.publishedAt} < ${after.at} or (${posts.publishedAt} = ${after.at} and ${posts.id} < ${after.id}))`
          : undefined,
      ),
    )
    .orderBy(desc(posts.publishedAt), desc(posts.id))
    .limit(limit + 1);
  const page = rows.slice(0, limit);
  const [tagged, extras] = await Promise.all([publicTags(db, page), loadExtras(db, page)]);
  const items = page.map((row) => toSummary(row, tagged, extras));
  const last = items[items.length - 1];
  return {
    items,
    nextCursor: rows.length > limit && last ? encodeCursor(last.publishedAt, last.id) : null,
  };
}

/**
 * The addresses of the live pages (About, Contact), oldest first, for the sitemap. A sample page is
 * left out (D-151). Pages are not in
 * the home list, the tag pages or the feed, so the sitemap is how a search engine finds them.
 * At most `limit` (500), which is far more than a site has.
 */
export async function listPublishedPageAddresses(
  db: Db,
  limit = 500,
): Promise<{ slug: string; publishedAt: Date }[]> {
  const rows = await db
    .select({ slug: posts.slug, publishedAt: posts.publishedAt })
    .from(posts)
    .where(and(LIVE, eq(posts.kind, "page"), eq(posts.isSample, false)))
    .orderBy(posts.publishedAt, posts.id)
    .limit(Math.min(Math.max(Math.trunc(limit), 1), 500));
  return rows.flatMap((row) =>
    row.publishedAt ? [{ slug: row.slug, publishedAt: row.publishedAt }] : [],
  );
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
  const [tagged, extras] = await Promise.all([publicTags(db, [row]), loadExtras(db, [row])]);
  return {
    ...toSummary(row, tagged, extras),
    content: parseContent(row.content),
    isSample: row.isSample,
  };
}

/** The newest live posts with their text, for the RSS feed. At most 50. Sample posts are left out (D-151). */
export async function listPublishedWithContent(db: Db, limit = 20): Promise<PublicPost[]> {
  const rows = await db
    .select()
    .from(posts)
    .where(and(LIVE, eq(posts.kind, "post"), eq(posts.isSample, false)))
    .orderBy(desc(posts.publishedAt), desc(posts.id))
    .limit(Math.min(Math.max(Math.trunc(limit), 1), 50));
  const [tagged, extras] = await Promise.all([publicTags(db, rows), loadExtras(db, rows)]);
  return rows.map((row) => ({
    ...toSummary(row, tagged, extras),
    content: parseContent(row.content),
    isSample: row.isSample,
  }));
}

/** A search hit: the post as a reader sees it, and a short piece of its text around the match. */
export interface SearchHit extends PublicPostSummary {
  /** Plain text. The words that matched are between U+0001 (start) and U+0002 (end). Never HTML. */
  snippet: string;
}

const SEARCH_LIMIT = 20;

/**
 * Searches the live posts and pages. Only a row of the search index that points at a live post is
 * ever returned, so a draft, a taken-down post and a deleted post cannot show up. Better matches
 * come first (a match in the title counts most). Returns at most 20. Nothing is stored or logged
 * about what was searched.
 */
export async function searchPublishedPosts(db: Db, text: string): Promise<SearchHit[]> {
  const match = searchMatch(text);
  if (!match) return [];
  let found: { id: string; snippet: string }[];
  try {
    found = await db.all<{ id: string; snippet: string }>(
      sql`select post_id as id, snippet(post_search, 2, char(1), char(2), '…', 24) as snippet from post_search where post_search match ${match} order by bm25(post_search, 0.0, 8.0, 1.0, 3.0) limit ${SEARCH_LIMIT}`,
    );
  } catch {
    // A table that does not exist yet (a site that has not run its updates) finds nothing.
    return [];
  }
  if (found.length === 0) return [];
  const rows = await db
    .select()
    .from(posts)
    .where(
      and(
        LIVE,
        sql`${posts.id} in (${sql.join(
          found.map((hit) => sql`${hit.id}`),
          sql`, `,
        )})`,
      ),
    );
  const [tagged, extras] = await Promise.all([publicTags(db, rows), loadExtras(db, rows)]);
  const byId = new Map(rows.map((row) => [row.id, row]));
  return found.flatMap((hit) => {
    const row = byId.get(hit.id);
    return row ? [{ ...toSummary(row, tagged, extras), snippet: hit.snippet }] : [];
  });
}
