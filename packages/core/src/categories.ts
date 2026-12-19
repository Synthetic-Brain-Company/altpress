import { and, categories, type Db, eq, isNull, posts, sql } from "@altpress/db";
import { generateId } from "@altpress/ids";
import { activityInsert } from "./activity";
import { CoreError } from "./errors";
import { type Actor, assertAllowed } from "./permissions";
import { tagSlug } from "./tags";

export const MAX_CATEGORY_LENGTH = 40;
// biome-ignore lint/suspicious/noControlCharactersInRegex: this is the check for them.
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/;

export interface CategoryRecord {
  id: string;
  name: string;
  slug: string;
}

/** A category with the number of live posts in it. */
export interface CategoryWithCount extends CategoryRecord {
  postCount: number;
}

function invalid(message: string, field: string): CoreError {
  return new CoreError("invalid_input", message, field);
}

/** One category name: text, trimmed, spaces collapsed, at most 40 characters, with a letter or number. */
export function checkedCategoryName(
  value: unknown,
  field = "name",
): { name: string; slug: string } {
  if (typeof value !== "string") throw invalid("A category must be text.", field);
  const name = value.trim().replace(/\s+/g, " ");
  if (name.length === 0) throw invalid("Write a name for the category.", field);
  if (name.length > MAX_CATEGORY_LENGTH) {
    throw invalid(`A category can be at most ${MAX_CATEGORY_LENGTH} characters.`, field);
  }
  if (CONTROL_CHARACTERS.test(name)) {
    throw invalid("A category cannot hold control characters.", field);
  }
  const slug = tagSlug(name);
  if (!slug) throw invalid("A category needs at least one letter or number.", field);
  return { name, slug };
}

/**
 * The category a post is put in. It must be one that exists: a category is made by the Owner or
 * an Editor, never by naming it on a post. Null takes the post out of its category.
 */
export async function checkedCategoryId(db: Db, value: unknown): Promise<string | null> {
  if (value === null) return null;
  if (typeof value !== "string" || !/^cat_[0-9A-Za-z]{24}$/.test(value)) {
    throw invalid("Pick a category from the list.", "categoryId");
  }
  const [found] = await db
    .select({ id: categories.id })
    .from(categories)
    .where(eq(categories.id, value))
    .limit(1);
  if (!found) throw invalid("This category was not found. Pick one from the list.", "categoryId");
  return value;
}

/** All categories, by name, with how many live posts are in each. */
export async function listCategories(db: Db, actor: Actor): Promise<CategoryWithCount[]> {
  assertAllowed(actor, "posts.read");
  const rows = await db
    .select({
      id: categories.id,
      name: categories.name,
      slug: categories.slug,
      postCount: sql<number>`count(${posts.id})`,
    })
    .from(categories)
    .leftJoin(
      posts,
      and(
        eq(posts.categoryId, categories.id),
        eq(posts.status, "published"),
        isNull(posts.deletedAt),
      ),
    )
    .groupBy(categories.id)
    .orderBy(categories.name)
    .limit(200);
  return rows.map((row) => ({ ...row, postCount: Number(row.postCount) }));
}

/**
 * Makes a category, or gives back the one that has the same address. Only an Owner or an Editor
 * may (the same people who may edit any post). `created` is false when it was there already.
 */
export async function createCategory(
  db: Db,
  actor: Actor,
  name: unknown,
): Promise<{ category: CategoryRecord; created: boolean }> {
  assertAllowed(actor, "posts.edit_any");
  const wanted = checkedCategoryName(name);
  const [earlier] = await db
    .select()
    .from(categories)
    .where(eq(categories.slug, wanted.slug))
    .limit(1);
  if (earlier) {
    return {
      category: { id: earlier.id, name: earlier.name, slug: earlier.slug },
      created: false,
    };
  }
  const id = generateId("cat");
  await db.batch([
    db
      .insert(categories)
      .values({ id, name: wanted.name, slug: wanted.slug })
      .onConflictDoNothing(),
    activityInsert(db, actor, { action: "category.created", targetType: "category", targetId: id }),
  ]);
  // If another request made it first, theirs is the one that stands.
  const [row] = await db.select().from(categories).where(eq(categories.slug, wanted.slug)).limit(1);
  if (!row) throw new Error("The category was not saved.");
  return {
    category: { id: row.id, name: row.name, slug: row.slug },
    created: row.id === id,
  };
}
