import { and, type Db, desc, media, sql } from "@altpress/db";
import { generateId } from "@altpress/ids";
import { activityInsert } from "./activity";
import { decodeCursor, encodeCursor } from "./cursor";
import { CoreError } from "./errors";
import { IMAGE_TYPES, type ImageType, readImageInfo } from "./image-info";
import { type Actor, assertAllowed } from "./permissions";
import { readSettingForServer } from "./settings";

/** Where a picture's bytes are kept. `R2Bucket` fits this. Tests use a small fake. */
export interface MediaStore {
  put(
    key: string,
    value: ArrayBuffer | Uint8Array,
    options?: { httpMetadata?: { contentType?: string } },
  ): Promise<unknown>;
  delete(key: string): Promise<void>;
}

/** The address of a picture on the site. Posts hold this and nothing else. */
export const mediaPath = (id: string) => `/media/${id}`;
/** The key of a picture's bytes in R2. */
export const mediaKey = (id: string) => `media/${id}`;

/** The default limit for one upload. The owner can set `media.maxbytes` (a number of bytes). */
export const DEFAULT_MAX_BYTES = 10 * 1024 * 1024;
/** The most an owner can allow. A Worker has 128 MB of memory, and the upload is read whole. */
export const CEILING_MAX_BYTES = 50 * 1024 * 1024;
const MAX_FILENAME_LENGTH = 100;

export interface MediaRecord {
  id: string;
  /** The address to put in a post, such as `/media/med_…`. */
  url: string;
  filename: string;
  contentType: ImageType;
  size: number;
  width: number;
  height: number;
}

/** The upload limit in bytes: the `media.maxbytes` setting if it is a sensible number, else the default. */
export async function maxUploadBytes(db: Db): Promise<number> {
  const value = await readSettingForServer(db, "media.maxbytes");
  if (typeof value === "number" && Number.isInteger(value) && value >= 1024) {
    return Math.min(value, CEILING_MAX_BYTES);
  }
  return DEFAULT_MAX_BYTES;
}

/** A name that is safe to show: no folders, no control characters, not too long. Never used as a path. */
export function cleanFilename(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "";
  // biome-ignore lint/suspicious/noControlCharactersInRegex: this is the check for them.
  const clean = base.replace(/[\u0000-\u001f\u007f-\u009f]/g, "").trim();
  return (clean || "image").slice(0, MAX_FILENAME_LENGTH);
}

function megabytes(bytes: number): string {
  return `${Math.round((bytes / (1024 * 1024)) * 10) / 10} MB`;
}

/**
 * Saves a picture. The type and size come from the bytes. Owner, Editor and Author may, and a key
 * with `media:write`. The bytes go to R2 first, then the row and the activity entry are saved
 * together. If that fails, the bytes are removed again.
 */
export async function uploadMedia(
  db: Db,
  store: MediaStore,
  actor: Actor,
  file: { bytes: Uint8Array; filename: string },
): Promise<MediaRecord> {
  assertAllowed(actor, "media.upload");
  if (actor.type === "system")
    throw new CoreError("not_allowed", "You do not have permission to do this.");
  const limit = await maxUploadBytes(db);
  if (file.bytes.byteLength === 0) {
    throw new CoreError("invalid_input", "The file is empty. Pick a picture.", "file");
  }
  if (file.bytes.byteLength > limit) {
    throw new CoreError(
      "invalid_input",
      `This picture is too big. The limit is ${megabytes(limit)}. Make it smaller and try again.`,
      "file",
    );
  }
  const info = readImageInfo(file.bytes);
  if (!info) {
    throw new CoreError(
      "invalid_input",
      "AltPress cannot use this file. Pick a JPEG, PNG, GIF or WebP picture.",
      "file",
    );
  }

  const id = generateId("med");
  const filename = cleanFilename(file.filename);
  await store.put(mediaKey(id), file.bytes, { httpMetadata: { contentType: info.contentType } });
  try {
    await db.batch([
      db.insert(media).values({
        id,
        filename,
        contentType: info.contentType,
        byteSize: file.bytes.byteLength,
        width: info.width,
        height: info.height,
        createdByType: actor.type === "user" ? "user" : "agent_key",
        createdById: actor.id,
      }),
      activityInsert(db, actor, {
        action: "media.uploaded",
        targetType: "media",
        targetId: id,
        details: { contentType: info.contentType, bytes: file.bytes.byteLength },
      }),
    ]);
  } catch (error) {
    await store.delete(mediaKey(id)).catch(() => {
      console.error("A picture could not be removed after its record failed to save.");
    });
    throw error;
  }
  return {
    id,
    url: mediaPath(id),
    filename,
    contentType: info.contentType,
    size: file.bytes.byteLength,
    width: info.width,
    height: info.height,
  };
}

const DEFAULT_LIST_SIZE = 24;
const MAX_LIST_SIZE = 100;

/** A picture in the library, with the time it was added. */
export interface LibraryPicture extends MediaRecord {
  createdAt: Date;
}

/**
 * The pictures that were uploaded, newest first, a page at a time. Whoever may add a picture may
 * see the library (staff, or a key with `media:write`). Pictures are public on the site anyway.
 */
export async function listMedia(
  db: Db,
  actor: Actor,
  options: { cursor?: string; limit?: number } = {},
): Promise<{ items: LibraryPicture[]; nextCursor: string | null }> {
  assertAllowed(actor, "media.upload");
  const limit = Math.min(
    Math.max(Math.trunc(options.limit ?? DEFAULT_LIST_SIZE), 1),
    MAX_LIST_SIZE,
  );
  const after = options.cursor ? decodeCursor(options.cursor) : null;
  const rows = await db
    .select()
    .from(media)
    .where(
      and(
        after
          ? sql`(${media.createdAt} < ${after.at} or (${media.createdAt} = ${after.at} and ${media.id} < ${after.id}))`
          : undefined,
      ),
    )
    .orderBy(desc(media.createdAt), desc(media.id))
    .limit(limit + 1);
  const items = rows.slice(0, limit).flatMap((row) => {
    const contentType = IMAGE_TYPES.find((type) => type === row.contentType);
    return contentType
      ? [
          {
            id: row.id,
            url: mediaPath(row.id),
            filename: row.filename,
            contentType,
            size: row.byteSize,
            width: row.width,
            height: row.height,
            createdAt: row.createdAt,
          },
        ]
      : [];
  });
  const last = rows[limit - 1];
  return {
    items,
    nextCursor: rows.length > limit && last ? encodeCursor(last.createdAt, last.id) : null,
  };
}
