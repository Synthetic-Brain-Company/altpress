import { call } from "./settings-api";
import { slugOf } from "./tags";

/** Tags and categories are both "labels" on a post. They share one screen. */
export type LabelKind = "tag" | "category";

export interface Label {
  id: string;
  name: string;
  slug: string;
  postCount: number;
}

/** The longest name, the same for both (the server says the same, in `packages/core`). */
export const MAX_LABEL_LENGTH = 40;

const BASE = { tag: "/api/v1/tags", category: "/api/v1/categories" } as const;

export const labelsApi = (kind: LabelKind) => ({
  list: async () => (await call<{ data: Label[] }>("", {}, BASE[kind])).data,
  rename: (id: string, name: string) =>
    call<Omit<Label, "postCount">>(
      `/${encodeURIComponent(id)}`,
      { method: "PATCH", body: JSON.stringify({ name }) },
      BASE[kind],
    ),
  remove: (id: string) =>
    call<void>(`/${encodeURIComponent(id)}`, { method: "DELETE" }, BASE[kind]),
});

/** Only an Owner or an Editor may rename or delete a label. The server checks it again. */
export function canManageLabels(role: unknown): boolean {
  return role === "owner" || role === "editor";
}

/** A name as typed: spaces trimmed and collapsed. The server cleans it the same way. */
export function cleanLabelName(typed: string): string {
  return typed.trim().replace(/\s+/g, " ");
}

/** The public page of a label, for example `/tag/home-loans`. */
export function labelAddress(kind: LabelKind, slug: string): string {
  return `/${kind}/${slug}`;
}

export type RenameCheck =
  { ok: true; name: string; addressChanges: boolean } | { ok: false; problem: string | null };

/**
 * What a typed new name would do. `problem: null` means nothing to send (no change). A different
 * name that gives the same address (only the capital letters change) is sent, and the address stays.
 */
export function checkRename(kind: LabelKind, current: Label, typed: string): RenameCheck {
  const name = cleanLabelName(typed);
  if (name === current.name) return { ok: false, problem: null };
  if (name === "") return { ok: false, problem: `Type a name for the ${kind}.` };
  if (name.length > MAX_LABEL_LENGTH) {
    return { ok: false, problem: `A ${kind} can be at most ${MAX_LABEL_LENGTH} characters.` };
  }
  const slug = slugOf(name);
  if (slug === "") return { ok: false, problem: `A ${kind} needs at least one letter or number.` };
  return { ok: true, name, addressChanges: slug !== current.slug };
}

/** Plain words for the check before a delete. The posts stay. */
export function deleteWarning(kind: LabelKind, label: Label): string {
  const posts =
    label.postCount === 0
      ? "No post uses it."
      : label.postCount === 1
        ? "It comes off 1 post."
        : `It comes off ${label.postCount} posts.`;
  return `Delete the ${kind} “${label.name}”? ${posts} The posts stay. Its page at ${labelAddress(kind, label.slug)} stops working.`;
}
