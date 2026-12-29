import { call } from "./settings-api";

export interface AuthorItem {
  id: string;
  name: string;
}

export const postSettingsApi = {
  /** The team members a post may name as its author. */
  authors: () => call<{ data: AuthorItem[] }>("", {}, "/api/v1/authors"),
  /** A picture ID puts the cover on the post. null takes it off. */
  saveCover: (postId: string, mediaId: string | null) =>
    call<{ cover: { id: string; url: string; width: number; height: number } | null }>(
      `/${postId}`,
      { method: "PATCH", body: JSON.stringify({ coverMediaId: mediaId }) },
      "/api/v1/posts",
    ),
  /** A team member's ID shows them as the author. null shows no author. */
  saveAuthor: (postId: string, authorId: string | null) =>
    call<{ author: AuthorItem | null }>(
      `/${postId}`,
      { method: "PATCH", body: JSON.stringify({ authorId }) },
      "/api/v1/posts",
    ),
};

export type SeoField = "seoTitle" | "seoDescription" | "slug" | "emailSubject" | "emailPreview";

export const MAX_SLUG_LENGTH = 60;
/** What search engines show best. These are hints, not limits. */
export const SEO_TITLE_HINT = 60;
export const SEO_DESCRIPTION_HINT = 160;
/** What inboxes show best. These are hints, not limits. */
export const EMAIL_SUBJECT_HINT = 50;
export const EMAIL_PREVIEW_HINT = 90;

/** Saves one search or email field. An empty one goes back to the default. */
export function saveSeoField(postId: string, field: SeoField, value: string) {
  return call<{
    seoTitle: string;
    seoDescription: string;
    slug: string;
    emailSubject: string;
    emailPreview: string;
  }>(`/${postId}`, { method: "PATCH", body: JSON.stringify({ [field]: value }) }, "/api/v1/posts");
}

/** What the writer typed as an address, made safe: lower case, letters and numbers, single dashes. */
export function cleanAddress(typed: string): string {
  return typed
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, MAX_SLUG_LENGTH)
    .replace(/-+$/g, "");
}

/** "42 characters. About 60 show best." for the box under a search field. */
export function lengthHint(length: number, best: number): string {
  const noun = length === 1 ? "character" : "characters";
  return `${length} ${noun}. About ${best} show best in search.`;
}

/** The value of the author box: the person's ID, or "" for no author. */
export function authorValue(author: AuthorItem | null): string {
  return author?.id ?? "";
}

/** The ID to send for what the box says. "" means no author. */
export function authorToSend(value: string): string | null {
  return value === "" ? null : value;
}

/** "42 characters. About 50 show best in an inbox." for the box under an email field. */
export function emailLengthHint(length: number, best: number): string {
  const noun = length === 1 ? "character" : "characters";
  return `${length} ${noun}. About ${best} show best in an inbox.`;
}
