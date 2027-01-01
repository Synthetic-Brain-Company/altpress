import {
  and,
  categories,
  type Db,
  eq,
  isNull,
  posts,
  postTags,
  sql,
  tags,
  termRedirects,
} from "@altpress/db";
import { activityInsert } from "./activity";
import type { CategoryRecord } from "./categories";
import { checkedCategoryName } from "./categories";
import { contentVersionBump } from "./content-version";
import { CoreError } from "./errors";
import { type Actor, assertAllowed } from "./permissions";
import { keepSearchFresh } from "./search";
import { checkedTagName, type TagRecord } from "./tags";

// Rename and delete for tags and categories. Only an Owner or an Editor (the people who may edit
// any post) may. A key never can. Deleting removes the label only: a post stays, and just loses
// the tag or the category.

const MAX_SLUG_LENGTH = 100;

type Kind = "tag" | "category";

function notFound(kind: Kind): CoreError {
  return new CoreError("not_found", `This ${kind} was not found.`);
}

function clash(kind: Kind): CoreError {
  return new CoreError("conflict", `Another ${kind} already has this name.`, "name");
}

/** The live posts (published, not deleted) that carry a tag or sit in a category. */
async function liveIds(db: Db, kind: Kind, id: string): Promise<string[]> {
  const live = and(eq(posts.status, "published"), isNull(posts.deletedAt));
  if (kind === "category") {
    const rows = await db
      .select({ id: posts.id })
      .from(posts)
      .where(and(live, eq(posts.categoryId, id)));
    return rows.map((row) => row.id);
  }
  const rows = await db
    .select({ id: posts.id })
    .from(posts)
    .innerJoin(postTags, eq(postTags.postId, posts.id))
    .where(and(live, eq(postTags.tagId, id)));
  return rows.map((row) => row.id);
}

/** The search index holds the tags of a live post, so those rows are made again after a change. */
async function refreshSearch(db: Db, ids: string[]): Promise<void> {
  for (const id of ids) await keepSearchFresh(db, id);
}

/** Renames a tag. The address follows the name, and the old address goes to the new one. */
export async function renameTag(
  db: Db,
  actor: Actor,
  id: string,
  name: unknown,
): Promise<TagRecord> {
  assertAllowed(actor, "posts.edit_any");
  const wanted = checkedTagName(name);
  const [row] = await db.select().from(tags).where(eq(tags.id, id)).limit(1);
  if (!row) throw notFound("tag");
  const slugChanged = wanted.slug !== row.slug;
  const live = await liveIds(db, "tag", id);
  try {
    await db.batch([
      db.update(tags).set({ name: wanted.name, slug: wanted.slug }).where(eq(tags.id, id)),
      ...(slugChanged ? redirectStatements(db, "tag", id, row.slug) : []),
      activityInsert(db, actor, {
        action: "tag.renamed",
        targetType: "tag",
        targetId: id,
        details: { addressChanged: slugChanged, livePosts: live.length },
      }),
      ...(live.length > 0 ? [contentVersionBump(db)] : []),
    ]);
  } catch (error) {
    // Two requests wanted one address at the same moment: the database let only one win.
    const [other] = await db.select({ id: tags.id }).from(tags).where(eq(tags.slug, wanted.slug));
    if (other && other.id !== id) throw clash("tag");
    throw error;
  }
  await refreshSearch(db, live);
  return { id, name: wanted.name, slug: wanted.slug };
}

/** Renames a category. The address follows the name, and the old address goes to the new one. */
export async function renameCategory(
  db: Db,
  actor: Actor,
  id: string,
  name: unknown,
): Promise<CategoryRecord> {
  assertAllowed(actor, "posts.edit_any");
  const wanted = checkedCategoryName(name);
  const [row] = await db.select().from(categories).where(eq(categories.id, id)).limit(1);
  if (!row) throw notFound("category");
  const slugChanged = wanted.slug !== row.slug;
  const live = await liveIds(db, "category", id);
  try {
    await db.batch([
      db
        .update(categories)
        .set({ name: wanted.name, slug: wanted.slug })
        .where(eq(categories.id, id)),
      ...(slugChanged ? redirectStatements(db, "category", id, row.slug) : []),
      activityInsert(db, actor, {
        action: "category.renamed",
        targetType: "category",
        targetId: id,
        details: { addressChanged: slugChanged, livePosts: live.length },
      }),
      ...(live.length > 0 ? [contentVersionBump(db)] : []),
    ]);
  } catch (error) {
    const [other] = await db
      .select({ id: categories.id })
      .from(categories)
      .where(eq(categories.slug, wanted.slug));
    if (other && other.id !== id) throw clash("category");
    throw error;
  }
  return { id, name: wanted.name, slug: wanted.slug };
}

/** The old address leads to the term. If it led somewhere before, it now leads here. */
function redirectStatements(db: Db, kind: Kind, id: string, oldSlug: string) {
  return [
    db
      .insert(termRedirects)
      .values({ kind, oldSlug, termId: id })
      .onConflictDoUpdate({
        target: [termRedirects.kind, termRedirects.oldSlug],
        set: { termId: id },
      }),
  ];
}

/** Deletes a tag. Every post that had it just loses it. */
export async function deleteTag(db: Db, actor: Actor, id: string): Promise<void> {
  assertAllowed(actor, "posts.edit_any");
  const [row] = await db.select({ id: tags.id }).from(tags).where(eq(tags.id, id)).limit(1);
  if (!row) throw notFound("tag");
  const live = await liveIds(db, "tag", id);
  await db.batch([
    // The links in `post_tags` go with the tag (ON DELETE CASCADE).
    db.delete(tags).where(eq(tags.id, id)),
    db.delete(termRedirects).where(eq(termRedirects.termId, id)),
    activityInsert(db, actor, {
      action: "tag.deleted",
      targetType: "tag",
      targetId: id,
      details: { livePosts: live.length },
    }),
    ...(live.length > 0 ? [contentVersionBump(db)] : []),
  ]);
  await refreshSearch(db, live);
}

/** Deletes a category. Every post in it just has none. */
export async function deleteCategory(db: Db, actor: Actor, id: string): Promise<void> {
  assertAllowed(actor, "posts.edit_any");
  const [row] = await db
    .select({ id: categories.id })
    .from(categories)
    .where(eq(categories.id, id))
    .limit(1);
  if (!row) throw notFound("category");
  const live = await liveIds(db, "category", id);
  await db.batch([
    // There is no foreign key on `posts.category_id`, so the posts are cleared here.
    db.update(posts).set({ categoryId: null }).where(eq(posts.categoryId, id)),
    db.delete(categories).where(eq(categories.id, id)),
    db.delete(termRedirects).where(eq(termRedirects.termId, id)),
    activityInsert(db, actor, {
      action: "category.deleted",
      targetType: "category",
      targetId: id,
      details: { livePosts: live.length },
    }),
    ...(live.length > 0 ? [contentVersionBump(db)] : []),
  ]);
}

/**
 * Where an old address goes now, as the new address, or null. A redirect is used only when no tag
 * or category has the old address today, so a label made later with that address is not hidden.
 */
export async function findRenamedSlug(db: Db, kind: Kind, slug: string): Promise<string | null> {
  const old = slug.slice(0, MAX_SLUG_LENGTH);
  const table = kind === "tag" ? tags : categories;
  const [current] = await db.select({ id: table.id }).from(table).where(eq(table.slug, old));
  if (current) return null;
  const [moved] = await db
    .select({ slug: table.slug })
    .from(termRedirects)
    .innerJoin(table, eq(table.id, termRedirects.termId))
    .where(and(eq(termRedirects.kind, kind), eq(termRedirects.oldSlug, old)));
  return moved?.slug ?? null;
}

/**
 * The tags and categories that have at least one live post (not a page), by name. For the sitemap
 * and `llms.txt`: a label that only a draft has is never listed.
 */
export async function listPublicTerms(db: Db): Promise<{
  tags: { name: string; slug: string }[];
  categories: { name: string; slug: string }[];
}> {
  // Sample posts do not count (D-151): a tag or category only they use is not listed for machines.
  const live = sql`${posts.status} = 'published' and ${posts.deletedAt} is null and ${posts.kind} = 'post' and ${posts.isSample} = 0`;
  const [tagRows, categoryRows] = await Promise.all([
    db
      .select({ name: tags.name, slug: tags.slug })
      .from(tags)
      .where(
        sql`exists (select 1 from ${postTags} join ${posts} on ${posts.id} = ${postTags.postId} where ${postTags.tagId} = ${tags.id} and ${live})`,
      )
      .orderBy(tags.name)
      .limit(500),
    db
      .select({ name: categories.name, slug: categories.slug })
      .from(categories)
      .where(
        sql`exists (select 1 from ${posts} where ${posts.categoryId} = ${categories.id} and ${live})`,
      )
      .orderBy(categories.name)
      .limit(200),
  ]);
  return { tags: tagRows, categories: categoryRows };
}
