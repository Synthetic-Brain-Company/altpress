import { call } from "./settings-api";

/** A post has at most this many tags. The server says the same (`packages/core`). */
export const MAX_TAGS = 5;
export const MAX_TAG_LENGTH = 40;

export interface TagItem {
  id: string;
  name: string;
  slug: string;
}

export interface TagWithCount extends TagItem {
  postCount: number;
}

export const tagsApi = {
  list: () => call<{ data: TagWithCount[] }>("", {}, "/api/v1/tags"),
  /** Gives the post exactly these tag names. New names make new tags. */
  save: (postId: string, names: string[]) =>
    call<{ tags: TagItem[] }>(
      `/${postId}`,
      { method: "PATCH", body: JSON.stringify({ tags: names }) },
      "/api/v1/posts",
    ),
};

/** The address form of a name, the same rule as the server: "Home Loans" and "home-loans" match. */
export function slugOf(name: string): string {
  return name
    .normalize("NFC")
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "");
}

export type TagChange = { tags: string[] } | { problem: string };

/** Adds what the writer typed. A leading # and a trailing comma are dropped. */
export function addTag(current: readonly string[], typed: string): TagChange {
  const name = typed.replace(/^#+/, "").replace(/,+$/, "").trim().replace(/\s+/g, " ");
  if (name === "") return { tags: [...current] };
  if (name.length > MAX_TAG_LENGTH) {
    return { problem: `A tag can be at most ${MAX_TAG_LENGTH} characters.` };
  }
  const slug = slugOf(name);
  if (slug === "") return { problem: "A tag needs at least one letter or number." };
  // The same tag twice is not an error. It stays once.
  if (current.some((existing) => slugOf(existing) === slug)) return { tags: [...current] };
  if (current.length >= MAX_TAGS) {
    return { problem: `A post can have up to ${MAX_TAGS} tags. Remove one first.` };
  }
  return { tags: [...current, name] };
}

export function removeTag(current: readonly string[], name: string): string[] {
  return current.filter((existing) => existing !== name);
}

/** The Tags column: the first tag, and "+2" for the rest, so a row stays one line high. */
export function tagsSummary(tags: readonly Pick<TagItem, "name">[]): {
  first: string | null;
  more: number;
} {
  return { first: tags[0]?.name ?? null, more: Math.max(tags.length - 1, 0) };
}

/** How many tags are left to add, in words. */
export function tagsLeft(count: number): string {
  const left = Math.max(MAX_TAGS - count, 0);
  if (left === 0) return "You have used all 5 tags.";
  return left === 1 ? "1 more tag allowed." : `${left} more tags allowed.`;
}
