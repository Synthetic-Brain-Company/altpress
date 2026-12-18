import type { PostItem } from "./posts";
import { call } from "./settings-api";

/** One post with its text (Tiptap JSON), as `GET /api/v1/posts/{id}` sends it. */
export interface PostDetail extends PostItem {
  content: Record<string, unknown>;
}

/** What the page keeps while the writer types. */
export interface Draft {
  title: string;
  subtitle: string;
  /** The Tiptap document as JSON text, so two drafts are easy to compare. */
  content: string;
}

export const NEW_POST_TITLE = "Untitled post";
export const SAVE_DELAY_MS = 1000;

export const editorApi = {
  get: (id: string) => call<PostDetail>(`/${id}`, {}, "/api/v1/posts"),
  create: () =>
    call<PostItem>(
      "",
      { method: "POST", body: JSON.stringify({ title: NEW_POST_TITLE }) },
      "/api/v1/posts",
    ),
  save: (id: string, draft: Draft) =>
    call<PostItem>(
      `/${id}`,
      {
        method: "PATCH",
        body: JSON.stringify({
          title: draft.title.trim() === "" ? NEW_POST_TITLE : draft.title,
          subtitle: draft.subtitle,
          content: JSON.parse(draft.content),
        }),
      },
      "/api/v1/posts",
    ),
};

export function sameDraft(a: Draft, b: Draft): boolean {
  return a.title === b.title && a.subtitle === b.subtitle && a.content === b.content;
}

export type SaveState = "saved" | "unsaved" | "saving" | "failed";

/** The words next to the Publish button. Every state has an icon and a word, never colour alone. */
export function saveLabel(state: SaveState): string {
  return {
    saved: "Saved",
    unsaved: "Unsaved changes",
    saving: "Saving…",
    failed: "Could not save",
  }[state];
}

/** What the writer sees at the Publish button for a post in this state. */
export function publishView(
  status: PostItem["status"],
): { kind: "publish"; label: string; confirm: string } | { kind: "live" } | { kind: "scheduled" } {
  if (status === "draft") return { kind: "publish", label: "Publish", confirm: "Publish now" };
  return status === "published" ? { kind: "live" } : { kind: "scheduled" };
}
