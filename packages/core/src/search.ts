import { type Db, posts, sql } from "@altpress/db";
import { tagsForPosts } from "./tags";

/** The longest search a reader may type. Anything after this is dropped. */
export const MAX_SEARCH_QUERY_LENGTH = 100;
/** At most this many words are used. More would only make the search slow. */
const MAX_SEARCH_WORDS = 8;

/**
 * Turns what a reader typed into a safe FTS5 query. Only letters, numbers and the marks that belong
 * to a letter (such as the vowel signs of Hindi) are kept, so the query can hold no FTS5 syntax (no
 * quotes, no `OR`, no `NEAR`, no column filters). Every word must match, and the last word may be
 * the start of a word ("gard" finds "gardens"). The index keeps the stem of each word ("running"
 * is "run"), so a whole word in any form is found, but half of a changed form ("runn") is not.
 * Null means there is nothing to look for.
 */
export function searchMatch(text: string): string | null {
  const words = text
    .slice(0, MAX_SEARCH_QUERY_LENGTH)
    .toLowerCase()
    .match(/[\p{L}\p{N}\p{M}]+/gu)
    ?.slice(0, MAX_SEARCH_WORDS);
  if (!words || words.length === 0) return null;
  return words.map((word, index) => `"${word}"${index === words.length - 1 ? "*" : ""}`).join(" ");
}

function collect(node: unknown, out: string[]): void {
  if (typeof node !== "object" || node === null) return;
  const { text, content } = node as { text?: unknown; content?: unknown };
  if (typeof text === "string") out.push(text);
  if (Array.isArray(content)) {
    for (const child of content) collect(child, out);
    // A space after a block, so the last word of one paragraph never joins the first of the next.
    out.push(" ");
  }
}

/** The words of a Tiptap document, for the search index. No marks, no tags. */
export function searchText(content: string): string {
  let doc: unknown;
  try {
    doc = JSON.parse(content);
  } catch {
    return "";
  }
  const out: string[] = [];
  collect(doc, out);
  return out.join(" ").replace(/\s+/g, " ").trim();
}

/**
 * Makes the search row of one post match the post. A live post (published, not deleted) gets one
 * row. Any other post has none. Safe to run twice. The two steps are not one batch, so a failure
 * between them leaves the post out of the index until `healSearch` puts it back.
 */
export async function syncPostSearch(db: Db, postId: string): Promise<void> {
  const [row] = await db.all<{
    id: string;
    title: string;
    content: string;
    status: string;
    deletedAt: number | null;
  }>(
    sql`select id, title, content, status, deleted_at as deletedAt from ${posts} where id = ${postId}`,
  );
  await db.run(sql`delete from post_search where post_id = ${postId}`);
  if (row?.status !== "published" || row.deletedAt !== null) return;
  const tagged = (await tagsForPosts(db, [postId])).get(postId) ?? [];
  await db.run(
    sql`insert into post_search (post_id, title, body, tags) values (${postId}, ${row.title}, ${searchText(row.content)}, ${tagged.map((tag) => tag.name).join(" ")})`,
  );
}

/**
 * `syncPostSearch` for after a change that already succeeded. A search index that is a little old
 * must never turn a saved change into an error, so a failure is logged (no text, no title) and
 * `healSearch` repairs the index later.
 */
export async function keepSearchFresh(db: Db, postId: string): Promise<void> {
  try {
    await syncPostSearch(db, postId);
  } catch {
    console.error("The search index could not be updated. The next clock run repairs it.");
  }
}

/**
 * The repair step for the 5-minute clock. It takes out rows of posts that are no longer live, and
 * adds the live posts that have no row (a site that had posts before search existed, or an update
 * that failed). At most 50 posts are added a run. Returns how many it added.
 */
export async function healSearch(db: Db): Promise<number> {
  await db.run(
    sql`delete from post_search where post_id not in (select id from ${posts} where status = 'published' and deleted_at is null)`,
  );
  const missing = await db.all<{ id: string }>(
    sql`select id from ${posts} where status = 'published' and deleted_at is null and id not in (select post_id from post_search) limit 50`,
  );
  for (const { id } of missing) await syncPostSearch(db, id);
  return missing.length;
}
