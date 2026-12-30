import { call } from "./settings-api";

export interface LetterDraft {
  id: string;
  /** The draft post the agent made. Open it in the editor. */
  postId: string;
  title: string;
  note: string;
  /** The 5 subject lines it suggests. A post has no field for them, so the writer copies one. */
  subjects: string[];
  /** The 3 preview texts it suggests. */
  previews: string[];
  sourcePostIds: string[];
  /** The research pack it also read. Empty when none. The pack may be deleted since. */
  researchPackId: string;
  createdAt: string;
}

export interface LetterPage {
  items: LetterDraft[];
  nextCursor: string | null;
}

/** A deleted letter. Its draft post is in the trash and goes for good on `purgeAt`. */
export interface DeletedLetter {
  id: string;
  postId: string;
  title: string;
  createdAt: string;
  deletedAt: string;
  purgeAt: string;
}

export interface DeletedLetterPage {
  items: DeletedLetter[];
  nextCursor: string | null;
}

/** What the link check found for one link (D-137). */
export type LinkStatus = "ok" | "broken" | "unsure" | "unreachable" | "skipped";

export interface LinkResult {
  url: string;
  status: LinkStatus;
  code: number | null;
  note: string;
}

export interface LinkCheck {
  checkedAt: string;
  total: number;
  truncated: boolean;
  links: LinkResult[];
}

/** The words and the order for each status. Problems come first. Never colour alone. */
export const LINK_STATUS_WORDS: Record<LinkStatus, string> = {
  broken: "Broken",
  unreachable: "No answer",
  unsure: "Not sure",
  skipped: "Not checked",
  ok: "Works",
};
const LINK_ORDER: LinkStatus[] = ["broken", "unreachable", "unsure", "skipped", "ok"];

/** The links with the ones that need a look first. The order inside a group stays the same. */
export function linksByTrouble(links: readonly LinkResult[]): LinkResult[] {
  return [...links].sort((a, b) => LINK_ORDER.indexOf(a.status) - LINK_ORDER.indexOf(b.status));
}

function plural(count: number, one: string, many: string): string {
  return count === 1 ? one : many;
}

/** One plain sentence about the result: how many links, and how many need a look. */
export function linkCheckSummary(check: Pick<LinkCheck, "total" | "truncated" | "links">): string {
  if (check.total === 0) return "This letter has no links.";
  const count = (status: LinkStatus) => check.links.filter((l) => l.status === status).length;
  const broken = count("broken");
  const none = count("unreachable");
  const unsure = count("unsure");
  const parts: string[] = [];
  if (broken > 0) parts.push(`${broken} ${plural(broken, "is", "are")} broken`);
  if (none > 0) parts.push(`${none} did not answer`);
  if (unsure > 0) parts.push(`${unsure} ${plural(unsure, "is", "are")} not sure`);
  const head = check.truncated
    ? `The letter has ${check.total} links. The first ${check.links.length} were checked.`
    : `Checked ${check.links.length} ${plural(check.links.length, "link", "links")}.`;
  return parts.length === 0 ? `${head} No problems found.` : `${head} ${parts.join(", ")}.`;
}

/** What the picture check found for one picture (D-138). */
export type ImageStatus = "ok" | "warning" | "broken";

export interface ImageResult {
  src: string;
  status: ImageStatus;
  bytes: number | null;
  width: number | null;
  height: number | null;
  notes: string[];
}

export interface ImageCheck {
  checkedAt: string;
  total: number;
  truncated: boolean;
  totalBytes: number;
  images: ImageResult[];
}

export const IMAGE_STATUS_WORDS: Record<ImageStatus, string> = {
  broken: "Missing",
  warning: "Needs a look",
  ok: "Fine",
};
const IMAGE_ORDER: ImageStatus[] = ["broken", "warning", "ok"];

/** The pictures with the ones that need a look first. The order inside a group stays the same. */
export function imagesByTrouble(images: readonly ImageResult[]): ImageResult[] {
  return [...images].sort((a, b) => IMAGE_ORDER.indexOf(a.status) - IMAGE_ORDER.indexOf(b.status));
}

/** A short size: "1.2 MB" or "340 KB". */
export function imageSize(bytes: number): string {
  return bytes >= 1_000_000
    ? `${Math.round(bytes / 100_000) / 10} MB`
    : `${Math.round(bytes / 1000)} KB`;
}

/** One plain sentence about the result: how many pictures, how heavy, and how many need a look. */
export function imageCheckSummary(
  check: Pick<ImageCheck, "total" | "truncated" | "totalBytes" | "images">,
): string {
  if (check.total === 0) return "This letter has no pictures.";
  const count = (status: ImageStatus) => check.images.filter((i) => i.status === status).length;
  const missing = count("broken");
  const look = count("warning");
  const parts: string[] = [];
  if (missing > 0) parts.push(`${missing} ${plural(missing, "is", "are")} missing`);
  if (look > 0) parts.push(`${look} ${plural(look, "needs", "need")} a look`);
  const head = check.truncated
    ? `The letter has ${check.total} pictures. The first ${check.images.length} were checked. They weigh ${imageSize(check.totalBytes)}.`
    : `Checked ${check.images.length} ${plural(check.images.length, "picture", "pictures")}. They weigh ${imageSize(check.totalBytes)}.`;
  return parts.length === 0 ? `${head} No problems found.` : `${head} ${parts.join(", ")}.`;
}

const LETTERS = "/api/v1/newsletter-drafts";

export const newsletterWritingApi = {
  /** Writes a letter. The same `idempotencyKey` again gives back the first draft and costs nothing. */
  ask: async (postIds: string[], note: string, idempotencyKey: string, researchPackId = "") =>
    (
      await call<{ draft: LetterDraft }>(
        "",
        {
          method: "POST",
          body: JSON.stringify({
            postIds,
            ...(note === "" ? {} : { note }),
            ...(researchPackId === "" ? {} : { researchPackId }),
          }),
          headers: { "idempotency-key": idempotencyKey },
        },
        LETTERS,
      )
    ).draft,
  /** Deletes a letter. Its draft post goes to the trash. A letter that is already gone answers 404. */
  remove: (id: string) =>
    call<undefined>(`/${encodeURIComponent(id)}`, { method: "DELETE" }, LETTERS),
  /** The deleted letters, the most recently deleted first. */
  trash: (cursor?: string) =>
    call<DeletedLetterPage>(
      cursor ? `/trash?cursor=${encodeURIComponent(cursor)}` : "/trash",
      {},
      LETTERS,
    ),
  /** Brings a deleted letter and its draft post back. A letter that is not in the trash answers 404. */
  restore: (id: string) =>
    call<{ restored: boolean }>(
      `/${encodeURIComponent(id)}/restore`,
      { method: "POST", body: JSON.stringify({}) },
      LETTERS,
    ),
  /** Checks the links of a letter (D-137). It only reads and keeps nothing. Can take a while. */
  linkCheck: (id: string) =>
    call<LinkCheck>(
      `/${encodeURIComponent(id)}/link-check`,
      { method: "POST", body: JSON.stringify({}) },
      LETTERS,
    ),
  /** Checks the pictures of a letter (D-138). It only reads and keeps nothing. */
  imageCheck: (id: string) =>
    call<ImageCheck>(
      `/${encodeURIComponent(id)}/image-check`,
      { method: "POST", body: JSON.stringify({}) },
      LETTERS,
    ),
  /** Deletes one deleted letter and its draft post for good (D-132). A letter that is not in the trash answers 404. */
  purge: (id: string) =>
    call<{ removed: boolean }>(
      `/${encodeURIComponent(id)}/purge`,
      { method: "POST", body: JSON.stringify({}) },
      LETTERS,
    ),
  /** Deletes every deleted letter and its draft post for good (D-129). At most 100 at a time. */
  emptyTrash: () =>
    call<{ removed: number; more: boolean }>(
      "/trash/empty",
      { method: "POST", body: JSON.stringify({}) },
      LETTERS,
    ),
  list: (cursor?: string) =>
    call<LetterPage>(cursor ? `?cursor=${encodeURIComponent(cursor)}` : "", {}, LETTERS),
};

export const MAX_LETTER_POSTS = 5;
export const NOTE_MAX = 500;

/** The note as the server reads it: trimmed, with runs of spaces made into one. */
export function cleanNote(text: string): string {
  return text.trim().replace(/\s+/g, " ");
}

/** True when 1 to 5 posts are picked and the note is not too long. */
export function canWrite(picked: string[], note: string): boolean {
  return (
    picked.length >= 1 && picked.length <= MAX_LETTER_POSTS && cleanNote(note).length <= NOTE_MAX
  );
}

/** Picks a post or lets it go. A sixth post is not added. The order of picking is kept. */
export function togglePost(picked: string[], id: string): string[] {
  if (picked.includes(id)) return picked.filter((one) => one !== id);
  return picked.length >= MAX_LETTER_POSTS ? picked : [...picked, id];
}

/** "2 of 5 posts picked", or what to do when none is. */
export function pickedLabel(count: number): string {
  return count === 0
    ? `Pick 1 to ${MAX_LETTER_POSTS} posts.`
    : `${count} of ${MAX_LETTER_POSTS} ${count === 1 ? "post" : "posts"} picked`;
}

interface Attempt {
  signature: string;
  key: string;
}

/**
 * The key that makes a retry safe. The same posts in the same order with the same note get the
 * same key until a run works, so a second click after a lost connection gives back the first draft
 * and costs nothing. Any change gets a new key, a different research pack too.
 */
export function nextAttempt(
  previous: Attempt | null,
  picked: string[],
  note: string,
  makeKey: () => string,
  researchPackId = "",
): Attempt {
  const signature = JSON.stringify([picked, cleanNote(note), researchPackId]);
  return previous && previous.signature === signature ? previous : { signature, key: makeKey() };
}

/** A date as the writer reads it, for example "15 Dec 2026". Empty when it is not a date. */
export function letterDate(iso: string): string {
  const time = new Date(iso);
  return Number.isNaN(time.getTime())
    ? ""
    : time.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

/** The two kinds of line the agent suggests: the words for the page, and the post field each fills. */
export const LINE_KINDS = {
  subject: { noun: "subject line", field: "emailSubject" },
  preview: { noun: "preview text", field: "emailPreview" },
} as const;
export type LineKind = keyof typeof LINE_KINDS;
