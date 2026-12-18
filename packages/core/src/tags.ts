import { and, type Db, eq, inArray, isNull, posts, postTags, sql, tags } from "@altpress/db";
import { generateId } from "@altpress/ids";
import { activityInsert } from "./activity";
import { CoreError } from "./errors";
import { type Actor, assertAllowed } from "./permissions";

export const MAX_TAGS_PER_POST = 5;
export const MAX_TAG_LENGTH = 40;
// biome-ignore lint/suspicious/noControlCharactersInRegex: this is the check for them.
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/;

export interface TagRecord {
  id: string;
  name: string;
  slug: string;
}

/** A tag with the number of live posts that have it. */
export interface TagWithCount extends TagRecord {
  postCount: number;
}

/**
 * The address form of a tag name: lower case, letters and numbers of any script, one dash between
 * words. "Home Loans" and "home-loans" are the same tag. A name with no letter or number gives "".
 */
export function tagSlug(name: string): string {
  return name
    .normalize("NFC")
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "");
}

function invalid(message: string, field: string): CoreError {
  return new CoreError("invalid_input", message, field);
}

/** One tag name: text, trimmed, spaces collapsed, at most 40 characters, with a letter or number. */
export function checkedTagName(value: unknown, field = "name"): { name: string; slug: string } {
  if (typeof value !== "string") throw invalid("A tag must be text.", field);
  const name = value.trim().replace(/\s+/g, " ");
  if (name.length === 0) throw invalid("Write a name for the tag.", field);
  if (name.length > MAX_TAG_LENGTH) {
    throw invalid(`A tag can be at most ${MAX_TAG_LENGTH} characters.`, field);
  }
  if (CONTROL_CHARACTERS.test(name)) throw invalid("A tag cannot hold control characters.", field);
  const slug = tagSlug(name);
  if (!slug) throw invalid("A tag needs at least one letter or number.", field);
  return { name, slug };
}

/** The tags for a post: a list of names, at most 5. Two names with one address count once. */
export function checkedTags(value: unknown): { name: string; slug: string }[] {
  if (!Array.isArray(value)) throw invalid("The tags must be a list of names.", "tags");
  const seen = new Set<string>();
  const list: { name: string; slug: string }[] = [];
  for (const item of value) {
    const tag = checkedTagName(item, "tags");
    if (seen.has(tag.slug)) continue;
    seen.add(tag.slug);
    list.push(tag);
  }
  if (list.length > MAX_TAGS_PER_POST) {
    throw invalid(`A post can have at most ${MAX_TAGS_PER_POST} tags.`, "tags");
  }
  return list;
}

/** The tags of each post, in the order the writer gave them. A post with none has no entry. */
export async function tagsForPosts(db: Db, postIds: string[]): Promise<Map<string, TagRecord[]>> {
  const found = new Map<string, TagRecord[]>();
  // D1 allows 100 bound values in one query, so ask in chunks.
  for (let start = 0; start < postIds.length; start += 50) {
    const rows = await db
      .select({
        postId: postTags.postId,
        id: tags.id,
        name: tags.name,
        slug: tags.slug,
      })
      .from(postTags)
      .innerJoin(tags, eq(tags.id, postTags.tagId))
      .where(inArray(postTags.postId, postIds.slice(start, start + 50)))
      .orderBy(postTags.postId, postTags.position);
    for (const row of rows) {
      const list = found.get(row.postId) ?? [];
      list.push({ id: row.id, name: row.name, slug: row.slug });
      found.set(row.postId, list);
    }
  }
  return found;
}

/**
 * The statements that give a post exactly these tags: new tags are made, the old links are
 * removed, the new links are added. Put them in the same `db.batch` as the post change and its
 * activity entry, so a failure leaves nothing half done. Tags that no post uses any more stay.
 */
export async function tagStatements(
  db: Db,
  actor: Actor,
  postId: string,
  wanted: { name: string; slug: string }[],
) {
  const existing =
    wanted.length === 0
      ? []
      : await db
          .select({ slug: tags.slug })
          .from(tags)
          .where(
            inArray(
              tags.slug,
              wanted.map((tag) => tag.slug),
            ),
          );
  const known = new Set(existing.map((row) => row.slug));
  const fresh = wanted.filter((tag) => !known.has(tag.slug));
  return [
    ...fresh.flatMap((tag) => {
      const id = generateId("tag");
      return [
        // A second request that made the same tag first wins. This one is then ignored.
        db.insert(tags).values({ id, name: tag.name, slug: tag.slug }).onConflictDoNothing(),
        activityInsert(db, actor, {
          action: "tag.created",
          targetType: "tag",
          targetId: id,
        }),
      ];
    }),
    db.delete(postTags).where(eq(postTags.postId, postId)),
    ...wanted.map((tag, index) =>
      db.insert(postTags).select(
        db
          .select({
            postId: sql<string>`${postId}`.as("post_id"),
            tagId: tags.id,
            position: sql<number>`${index}`.as("position"),
          })
          .from(tags)
          .where(eq(tags.slug, tag.slug)),
      ),
    ),
  ];
}

/** All tags, by name, with how many live posts use each. */
export async function listTags(db: Db, actor: Actor): Promise<TagWithCount[]> {
  assertAllowed(actor, "posts.read");
  const rows = await db
    .select({
      id: tags.id,
      name: tags.name,
      slug: tags.slug,
      postCount: sql<number>`count(${posts.id})`,
    })
    .from(tags)
    .leftJoin(postTags, eq(postTags.tagId, tags.id))
    .leftJoin(
      posts,
      and(eq(posts.id, postTags.postId), eq(posts.status, "published"), isNull(posts.deletedAt)),
    )
    .groupBy(tags.id)
    .orderBy(tags.name)
    .limit(500);
  return rows.map((row) => ({ ...row, postCount: Number(row.postCount) }));
}

/**
 * Makes a tag, or gives back the one that has the same address. Staff and keys with
 * `drafts:write` may. `created` is false when it was there already.
 */
export async function createTag(
  db: Db,
  actor: Actor,
  name: unknown,
): Promise<{ tag: TagRecord; created: boolean }> {
  assertAllowed(actor, "drafts.write", { resource: "new" });
  const wanted = checkedTagName(name);
  const [earlier] = await db.select().from(tags).where(eq(tags.slug, wanted.slug)).limit(1);
  if (earlier)
    return { tag: { id: earlier.id, name: earlier.name, slug: earlier.slug }, created: false };
  const id = generateId("tag");
  await db.batch([
    db.insert(tags).values({ id, name: wanted.name, slug: wanted.slug }).onConflictDoNothing(),
    activityInsert(db, actor, { action: "tag.created", targetType: "tag", targetId: id }),
  ]);
  // If another request made it first, theirs is the one that stands.
  const [row] = await db.select().from(tags).where(eq(tags.slug, wanted.slug)).limit(1);
  if (!row) throw new Error("The tag was not saved.");
  return { tag: { id: row.id, name: row.name, slug: row.slug }, created: row.id === id };
}
