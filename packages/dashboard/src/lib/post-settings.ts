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

/** The value of the author box: the person's ID, or "" for no author. */
export function authorValue(author: AuthorItem | null): string {
  return author?.id ?? "";
}

/** The ID to send for what the box says. "" means no author. */
export function authorToSend(value: string): string | null {
  return value === "" ? null : value;
}
