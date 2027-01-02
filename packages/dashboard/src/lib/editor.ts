import { dateLabel, type PostItem } from "./posts";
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

/**
 * A new post is saved as `{"type":"doc"}`, with no blocks. The editor cannot start in a document
 * with no block (it would open the post as read-only), so it starts in one empty paragraph. This
 * is only what the editor shows. Nothing is saved until the writer types.
 */
export function editableContent(content: Record<string, unknown>): Record<string, unknown> {
  if (content.type === "doc" && (!Array.isArray(content.content) || content.content.length === 0)) {
    return { type: "doc", content: [{ type: "paragraph" }] };
  }
  return content;
}

export const NEW_POST_TITLE = "Untitled post";
export const NEW_PAGE_TITLE = "Untitled page";
export const SAVE_DELAY_MS = 1000;

export const editorApi = {
  get: (id: string) => call<PostDetail>(`/${id}`, {}, "/api/v1/posts"),
  create: () =>
    call<PostItem>(
      "",
      { method: "POST", body: JSON.stringify({ title: NEW_POST_TITLE }) },
      "/api/v1/posts",
    ),
  /** A draft page (About, Contact). It is published like a post, and never emailed (D-168). */
  createPage: () =>
    call<PostItem>(
      "",
      { method: "POST", body: JSON.stringify({ title: NEW_PAGE_TITLE, kind: "page" }) },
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

/**
 * Where research facts go in the text (D-124). After the top-level block that holds the cursor, so a
 * paragraph is never split and a list is never cut in two. When the writer has not put a cursor in
 * the text yet, or the cursor is not inside a block, they go where it is, or at the end.
 */
export function factsPosition(input: {
  /** True once the writer has put the cursor in the text. */
  placed: boolean;
  /** The end of the selection. */
  to: number;
  /** How deep the selection is. 0 is between top-level blocks. */
  depth: number;
  /** The position after the top-level block that holds the selection. Only used when depth is 1 or more. */
  afterTopBlock: number;
  /** The size of the whole text. */
  docSize: number;
}): { position: number; at: "cursor" | "end" } {
  if (!input.placed) return { position: input.docSize, at: "end" };
  const position = input.depth === 0 ? input.to : input.afterTopBlock;
  return { position: Math.min(position, input.docSize), at: "cursor" };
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

const MINUTE_MS = 60_000;
const YEAR_MS = 365 * 86_400_000;

/** A time in the form a `datetime-local` box uses, in the writer's own time zone: 2026-12-18T07:00. */
export function toLocalInput(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
}

/** The first time the box offers: an hour from now, on the hour. */
export function defaultScheduleValue(now: Date = new Date()): string {
  const next = new Date(now.getTime() + 60 * MINUTE_MS);
  next.setMinutes(0, 0, 0);
  return toLocalInput(next);
}

export type ScheduleChoice =
  { ok: true; iso: string; label: string } | { ok: false; message: string };

/**
 * Reads the box. The time is the writer's own local time. It must be in the future and within a
 * year (the API has the last word on both).
 */
export function readScheduleValue(
  value: string,
  now: Date = new Date(),
  timeZone?: string,
): ScheduleChoice {
  const at = new Date(value);
  if (value.trim() === "" || Number.isNaN(at.getTime())) {
    return { ok: false, message: "Pick a date and a time." };
  }
  if (at.getTime() <= now.getTime()) return { ok: false, message: "Pick a time in the future." };
  if (at.getTime() > now.getTime() + YEAR_MS) {
    return { ok: false, message: "Pick a time within the next year." };
  }
  return { ok: true, iso: at.toISOString(), label: scheduleLabel(at.toISOString(), now, timeZone) };
}

/** "Wed 16 Dec, 7:00 AM". */
export function scheduleLabel(iso: string, now: Date = new Date(), timeZone?: string): string {
  return dateLabel(
    { status: "scheduled", scheduledAt: iso, publishedAt: null, updatedAt: iso },
    now,
    timeZone,
  );
}
