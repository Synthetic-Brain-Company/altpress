import { type Db, inArray, media } from "@altpress/db";
import { activityInsert } from "./activity";
import { CoreError } from "./errors";
import { type Actor, assertAllowed } from "./permissions";

/** At most this many pictures are checked in one go. The rest are counted and left out. */
export const MAX_CHECKED_IMAGES = 30;
/** A file bigger than this is slow to load in an email. */
export const HEAVY_IMAGE_BYTES = 500_000;
/** An email is 600 pixels wide. Twice that is enough for a sharp screen. */
export const WIDE_IMAGE_PIXELS = 1200;

/**
 * What the check found for one picture.
 * - `broken`: the file is not on the site, so the letter would show an empty box.
 * - `warning`: it works, and something is worth a look (big file, very wide, no alt text).
 * - `ok`: nothing to say.
 */
export type ImageStatus = "ok" | "warning" | "broken";

export interface ImageResult {
  src: string;
  status: ImageStatus;
  /** From the saved file. Null when the file is missing. */
  bytes: number | null;
  width: number | null;
  height: number | null;
  /** Plain sentences for the writer. Empty when the picture is fine. */
  notes: string[];
}

export interface ImageCheck {
  checkedAt: Date;
  /** How many pictures the post has. */
  total: number;
  /** True when the post has more than `MAX_CHECKED_IMAGES`. */
  truncated: boolean;
  /** All the checked pictures added up. Missing files count as nothing. */
  totalBytes: number;
  images: ImageResult[];
}

/** A short size for a sentence: "1.2 MB" or "340 KB". */
function sizeWords(bytes: number): string {
  return bytes >= 1_000_000
    ? `${Math.round(bytes / 100_000) / 10} MB`
    : `${Math.round(bytes / 1000)} KB`;
}

/**
 * Checks the pictures of a letter before the writer sends it (D-138). The email uses each picture
 * at its full size, so a big file makes the email slow to open. Only a person can start it, it only
 * reads the saved size of each file (it never opens a file or another site), it never blocks
 * anything, and nothing is kept. The activity log gets the counts and no address.
 * `pictures` are the post's pictures (the caller reads them from the post).
 */
export async function checkImages(
  db: Db,
  actor: Actor,
  postId: string,
  pictures: readonly { src: string; alt: string }[],
): Promise<ImageCheck> {
  assertAllowed(actor, "agents.run");
  if (actor.type !== "user") {
    throw new CoreError("not_allowed", "Only a person can check the pictures of a letter.");
  }
  const chosen = pictures.slice(0, MAX_CHECKED_IMAGES);
  const ids = [...new Set(chosen.map((picture) => picture.src.replace("/media/", "")))];
  // At most 30 IDs, so one query stays far below the 100 values D1 allows.
  const known = new Map<string, { bytes: number; width: number; height: number }>();
  const rows = await db
    .select({ id: media.id, bytes: media.byteSize, width: media.width, height: media.height })
    .from(media)
    .where(inArray(media.id, ids));
  for (const row of rows) known.set(row.id, row);
  const images: ImageResult[] = chosen.map((picture) => {
    const file = known.get(picture.src.replace("/media/", ""));
    if (!file) {
      return {
        src: picture.src,
        status: "broken",
        bytes: null,
        width: null,
        height: null,
        notes: ["The file is not on your site any more. The letter would show an empty box."],
      };
    }
    const notes: string[] = [];
    if (file.bytes > HEAVY_IMAGE_BYTES) {
      notes.push(
        `The file is ${sizeWords(file.bytes)}. A big picture makes the email slow to open. Try a smaller one.`,
      );
    }
    if (file.width > WIDE_IMAGE_PIXELS) {
      notes.push(
        `It is ${file.width} pixels wide. An email shows it at 600 pixels, or 1200 on a sharp screen.`,
      );
    }
    if (picture.alt === "") {
      notes.push("It has no alt text. A reader who cannot see the picture gets nothing.");
    }
    return {
      src: picture.src,
      status: notes.length > 0 ? "warning" : "ok",
      bytes: file.bytes,
      width: file.width,
      height: file.height,
      notes,
    };
  });
  const count = (status: ImageStatus) => images.filter((image) => image.status === status).length;
  await activityInsert(db, actor, {
    action: "newsletter.images_checked",
    targetType: "post",
    targetId: postId,
    details: { checked: images.length, broken: count("broken"), warning: count("warning") },
  });
  return {
    checkedAt: new Date(),
    total: pictures.length,
    truncated: pictures.length > chosen.length,
    totalBytes: images.reduce((sum, image) => sum + (image.bytes ?? 0), 0),
    images,
  };
}
