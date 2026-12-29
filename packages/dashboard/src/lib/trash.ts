import type { PostItem } from "./posts";
import { call } from "./settings-api";

/** A deleted post. `purgeAt` is the time it is removed for good. */
export interface TrashItem extends PostItem {
  deletedAt: string;
  purgeAt: string;
}

export interface TrashPage {
  data: TrashItem[];
  nextCursor: string | null;
}

export const TRASH_PAGE_SIZE = 10;

export const trashApi = {
  list: (cursor: string | null) => {
    const query = new URLSearchParams({ limit: String(TRASH_PAGE_SIZE) });
    if (cursor) query.set("cursor", cursor);
    return call<TrashPage>(`/trash?${query}`, {}, "/api/v1/posts");
  },
  // The body is an empty JSON object: the API needs a JSON body on every write.
  restore: (id: string) =>
    call<PostItem>(`/${id}/restore`, { method: "POST", body: "{}" }, "/api/v1/posts"),
  /** Deletes one post in the trash for good (D-132). A post that is not in the trash answers 404. */
  purge: (id: string) =>
    call<{ removed: boolean }>(`/${id}/purge`, { method: "POST", body: "{}" }, "/api/v1/posts"),
  /** Deletes every post in the trash for good (D-130). At most 100 at a time: `more` says if some are left. */
  empty: () =>
    call<{ removed: number; more: boolean }>(
      "/trash/empty",
      { method: "POST", body: "{}" },
      "/api/v1/posts",
    ),
};

/** What Delete tells the writer about the trash. */
export const TRASH_NOTE = "It stays in Trash for 30 days. You can restore it until then.";

/** "Gone for good in 12 days". Days are counted up, so "in 1 day" is the last day. */
export function purgeLabel(purgeAt: string, now: Date = new Date()): string {
  const days = Math.ceil((new Date(purgeAt).getTime() - now.getTime()) / 86_400_000);
  if (days <= 0) return "Gone for good soon";
  return days === 1 ? "Gone for good in 1 day" : `Gone for good in ${days} days`;
}

/** Said after a restore. A post that was live is not live again. */
export function restoredNote(post: Pick<PostItem, "title">): string {
  return `"${post.title}" is back as a draft. Publish it again when you are ready.`;
}

/** "Deleted 8 min ago", "Deleted 3 days ago". */
export function deletedLabel(deletedAt: string, now: Date = new Date()): string {
  const minutes = Math.floor((now.getTime() - new Date(deletedAt).getTime()) / 60_000);
  if (minutes < 1) return "Deleted just now";
  if (minutes < 60) return `Deleted ${minutes} min ago`;
  if (minutes < 24 * 60) return `Deleted ${Math.floor(minutes / 60)} h ago`;
  const days = Math.floor(minutes / (24 * 60));
  return days === 1 ? "Deleted 1 day ago" : `Deleted ${days} days ago`;
}
