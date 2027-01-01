import {
  and,
  asc,
  categories,
  type Db,
  eq,
  inArray,
  media,
  posts,
  postTags,
  sql,
  subscribers,
  tags,
  user,
} from "@altpress/db";
import { activityInsert } from "./activity";
import { decodeCursor, encodeCursor } from "./cursor";
import { type Actor, assertAllowed } from "./permissions";

/** Posts are read this many at a time. Tags and authors are looked up for the whole page at once. */
export const EXPORT_POST_PAGE = 50;
const MEDIA_PAGE = 500;

export interface ExportSummary {
  posts: number;
  media: number;
  mediaBytes: number;
  subscribers: number;
}

/** Sample posts and pictures (D-151) are in an export only when the owner asks for them. */
export interface ExportOptions {
  includeSamples?: boolean;
}

const postFilter = (options: ExportOptions) =>
  options.includeSamples ? undefined : eq(posts.isSample, false);
const mediaFilter = (options: ExportOptions) =>
  options.includeSamples ? undefined : eq(media.isSample, false);

/** What an export will hold, so the caller can check the limits before the first byte is sent. */
export async function exportSummary(
  db: Db,
  actor: Actor,
  options: ExportOptions = {},
): Promise<ExportSummary> {
  assertAllowed(actor, "exports.create");
  const [[postRow], [mediaRow], [subscriberRow]] = await db.batch([
    db.select({ total: sql<number>`count(*)` }).from(posts).where(postFilter(options)),
    db
      .select({
        total: sql<number>`count(*)`,
        bytes: sql<number>`coalesce(sum(${media.byteSize}), 0)`,
      })
      .from(media)
      .where(mediaFilter(options)),
    db.select({ total: sql<number>`count(*)` }).from(subscribers),
  ]);
  return {
    posts: Number(postRow?.total ?? 0),
    media: Number(mediaRow?.total ?? 0),
    mediaBytes: Number(mediaRow?.bytes ?? 0),
    subscribers: Number(subscriberRow?.total ?? 0),
  };
}

export interface ExportPost {
  id: string;
  kind: "post" | "page";
  title: string;
  subtitle: string;
  slug: string;
  status: "draft" | "scheduled" | "published";
  delivery: string;
  /** The post as Tiptap JSON text, exactly as stored. */
  content: string;
  seoTitle: string;
  seoDescription: string;
  emailSubject: string;
  emailPreview: string;
  coverMediaId: string;
  scheduledAt: Date | null;
  publishedAt: Date | null;
  /** Set when the post is in the trash. A trashed post is exported too, until it is removed for good. */
  deletedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  /** Tag names, in the order the writer gave them. */
  tags: string[];
  category: string | null;
  /** The name of the staff member shown as the author. */
  author: string | null;
}

/**
 * Every post and page, oldest first, drafts and trashed ones too, with tag, category and author as
 * words. Owner only. It reads 50 at a time, so a big site never sits in memory whole.
 */
export async function* exportPosts(
  db: Db,
  actor: Actor,
  options: ExportOptions = {},
): AsyncGenerator<ExportPost> {
  assertAllowed(actor, "exports.create");
  const categoryNames = new Map<string, string>(
    (await db.select({ id: categories.id, name: categories.name }).from(categories)).map((row) => [
      row.id,
      row.name,
    ]),
  );
  let cursor: string | null = null;
  for (;;) {
    const after = cursor ? decodeCursor(cursor) : null;
    const rows = await db
      .select()
      .from(posts)
      .where(
        and(
          postFilter(options),
          after
            ? sql`(${posts.createdAt} > ${after.at} or (${posts.createdAt} = ${after.at} and ${posts.id} > ${after.id}))`
            : undefined,
        ),
      )
      .orderBy(asc(posts.createdAt), asc(posts.id))
      .limit(EXPORT_POST_PAGE);
    if (rows.length === 0) return;

    const ids = rows.map((row) => row.id);
    const authorIds = [...new Set(rows.map((row) => row.authorId).filter(Boolean))] as string[];
    const [tagRows, authorRows] = await Promise.all([
      db
        .select({ postId: postTags.postId, name: tags.name, position: postTags.position })
        .from(postTags)
        .innerJoin(tags, sql`${tags.id} = ${postTags.tagId}`)
        .where(inArray(postTags.postId, ids))
        .orderBy(asc(postTags.position)),
      authorIds.length > 0
        ? db.select({ id: user.id, name: user.name }).from(user).where(inArray(user.id, authorIds))
        : Promise.resolve([]),
    ]);
    const authorNames = new Map(authorRows.map((row) => [row.id, row.name]));
    const tagNames = new Map<string, string[]>();
    for (const row of tagRows)
      tagNames.set(row.postId, [...(tagNames.get(row.postId) ?? []), row.name]);

    for (const row of rows) {
      yield {
        id: row.id,
        kind: row.kind,
        title: row.title,
        subtitle: row.subtitle,
        slug: row.slug,
        status: row.status,
        delivery: row.delivery,
        content: row.content,
        seoTitle: row.seoTitle,
        seoDescription: row.seoDescription,
        emailSubject: row.emailSubject,
        emailPreview: row.emailPreview,
        coverMediaId: row.coverMediaId ?? "",
        scheduledAt: row.scheduledAt,
        publishedAt: row.publishedAt,
        deletedAt: row.deletedAt,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
        tags: tagNames.get(row.id) ?? [],
        category: row.categoryId ? (categoryNames.get(row.categoryId) ?? null) : null,
        author: row.authorId ? (authorNames.get(row.authorId) ?? null) : null,
      };
    }
    const last = rows[rows.length - 1];
    if (!last || rows.length < EXPORT_POST_PAGE) return;
    cursor = encodeCursor(last.createdAt, last.id);
  }
}

export interface ExportMedia {
  id: string;
  filename: string;
  contentType: string;
  size: number;
  width: number;
  height: number;
  createdAt: Date;
}

/** Every picture's record, oldest first. Owner only. The bytes are not read here. */
export async function listExportMedia(
  db: Db,
  actor: Actor,
  options: ExportOptions = {},
): Promise<ExportMedia[]> {
  assertAllowed(actor, "exports.create");
  const all: ExportMedia[] = [];
  let cursor: string | null = null;
  for (;;) {
    const after = cursor ? decodeCursor(cursor) : null;
    const rows = await db
      .select()
      .from(media)
      .where(
        and(
          mediaFilter(options),
          after
            ? sql`(${media.createdAt} > ${after.at} or (${media.createdAt} = ${after.at} and ${media.id} > ${after.id}))`
            : undefined,
        ),
      )
      .orderBy(asc(media.createdAt), asc(media.id))
      .limit(MEDIA_PAGE);
    for (const row of rows) {
      all.push({
        id: row.id,
        filename: row.filename,
        contentType: row.contentType,
        size: row.byteSize,
        width: row.width,
        height: row.height,
        createdAt: row.createdAt,
      });
    }
    const last = rows[rows.length - 1];
    if (!last || rows.length < MEDIA_PAGE) return all;
    cursor = encodeCursor(last.createdAt, last.id);
  }
}

/** Writes that a person downloaded everything. Counts only: no title, name or address goes in the log. */
export async function recordSiteExport(
  db: Db,
  actor: Actor,
  summary: ExportSummary,
): Promise<void> {
  assertAllowed(actor, "exports.create");
  await activityInsert(db, actor, {
    action: "export.created",
    targetType: "export",
    details: {
      posts: summary.posts,
      media: summary.media,
      subscribers: summary.subscribers,
    },
  });
}
