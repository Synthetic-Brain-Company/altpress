import { categories, type Db, inArray, media, user } from "@altpress/db";
import type { CategoryRecord } from "./categories";
import { mediaPath } from "./media";

/** A post's cover picture. The file is served at `url`. */
export interface PostCover {
  id: string;
  url: string;
  width: number;
  height: number;
}

/** A staff member shown as the author. Never an email. */
export interface PostAuthor {
  id: string;
  name: string;
}

interface Row {
  coverMediaId: string | null;
  authorId: string | null;
  categoryId: string | null;
}

const CHUNK = 50;

function unique(values: (string | null)[]): string[] {
  return [...new Set(values.filter((value): value is string => value !== null))];
}

/**
 * The cover pictures, authors and categories of some posts, asked for all at once. A cover or an author that
 * no longer exists (the row was removed) reads as none.
 */
export async function loadExtras(db: Db, rows: Row[]) {
  const covers = new Map<string, PostCover>();
  const authors = new Map<string, PostAuthor>();
  const categoryMap = new Map<string, CategoryRecord>();
  const categoryIds = unique(rows.map((row) => row.categoryId));
  const mediaIds = unique(rows.map((row) => row.coverMediaId));
  const userIds = unique(rows.map((row) => row.authorId));
  for (let start = 0; start < mediaIds.length; start += CHUNK) {
    const found = await db
      .select({ id: media.id, width: media.width, height: media.height })
      .from(media)
      .where(inArray(media.id, mediaIds.slice(start, start + CHUNK)));
    for (const item of found) {
      covers.set(item.id, {
        id: item.id,
        url: mediaPath(item.id),
        width: item.width,
        height: item.height,
      });
    }
  }
  for (let start = 0; start < userIds.length; start += CHUNK) {
    const found = await db
      .select({ id: user.id, name: user.name })
      .from(user)
      .where(inArray(user.id, userIds.slice(start, start + CHUNK)));
    for (const person of found) authors.set(person.id, { id: person.id, name: person.name });
  }
  for (let start = 0; start < categoryIds.length; start += CHUNK) {
    const found = await db
      .select({ id: categories.id, name: categories.name, slug: categories.slug })
      .from(categories)
      .where(inArray(categories.id, categoryIds.slice(start, start + CHUNK)));
    for (const item of found) categoryMap.set(item.id, item);
  }
  return {
    categoryOf: (row: Row): CategoryRecord | null =>
      row.categoryId ? (categoryMap.get(row.categoryId) ?? null) : null,
    coverOf: (row: Row): PostCover | null =>
      row.coverMediaId ? (covers.get(row.coverMediaId) ?? null) : null,
    authorOf: (row: Row): PostAuthor | null =>
      row.authorId ? (authors.get(row.authorId) ?? null) : null,
  };
}
