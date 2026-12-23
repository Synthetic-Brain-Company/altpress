import { and, type Db, eq, isNull, postRedirects, posts } from "@altpress/db";
import { assertCanImport } from "./import-posts";
import type { Actor } from "./permissions";

/** Longest old path that is kept. */
export const MAX_OLD_PATH_LENGTH = 300;

/**
 * The form an old address is kept in: a path from the root, no domain, query, fragment or
 * trailing slash, with the letters as they are. Anything else (a path with a space, `..`, `//`,
 * a control character or a backslash) gives null.
 */
export function normalizeOldPath(value: string): string | null {
  const path = value.length > 1 ? value.replace(/\/+$/, "") : value;
  if (!path.startsWith("/") || path === "/" || path.length > MAX_OLD_PATH_LENGTH) return null;
  if (path.includes("//") || path.split("/").some((part) => part === ".." || part === ".")) {
    return null;
  }
  // biome-ignore lint/suspicious/noControlCharactersInRegex: this is the check for them.
  if (/[\u0000-\u0020\u007f-\u009f\\?#]/.test(path)) return null;
  return path;
}

/**
 * Remembers that an old address goes to a post. The owner only (it is part of an import). A path
 * that is already kept is left as it is, so a second import never moves a link. Returns false when
 * the path is not one we keep.
 */
export async function saveImportedRedirect(
  db: Db,
  actor: Actor,
  postId: string,
  oldPath: string,
): Promise<boolean> {
  assertCanImport(actor);
  const path = normalizeOldPath(oldPath);
  if (!path) return false;
  await db.insert(postRedirects).values({ oldPath: path, postId }).onConflictDoNothing();
  return true;
}

/**
 * Where a reader should go from an old address: the slug of the live post it was kept for, or null.
 * A post that is a draft, scheduled or in the trash gives null, so the old address is "not found"
 * and nobody learns that the post exists.
 */
export async function findOldLinkSlug(db: Db, requestPath: string): Promise<string | null> {
  const path = normalizeOldPath(requestPath);
  if (!path) return null;
  const rows = await db
    .select({ slug: posts.slug })
    .from(postRedirects)
    .innerJoin(posts, eq(posts.id, postRedirects.postId))
    .where(
      and(eq(postRedirects.oldPath, path), eq(posts.status, "published"), isNull(posts.deletedAt)),
    )
    .limit(1);
  return rows[0]?.slug ?? null;
}
