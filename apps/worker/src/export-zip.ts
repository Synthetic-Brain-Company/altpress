import {
  type Actor,
  csvLine,
  type ExportMedia,
  type ExportOptions,
  type ExportPost,
  type ExportSummary,
  exportPosts,
  exportSubscribersPage,
  listExportMedia,
  listTopics,
  mediaKey,
  SUBSCRIBER_CSV_HEADER,
} from "@altpress/core";
import type { Db } from "@altpress/db";
import { renderMarkdown } from "@altpress/editor";
import { checkZipLimits, type ZipFile, zipStream } from "@altpress/exporter";

/** Small files (posts, lists) on top of the pictures, for the size check. A rough, generous figure. */
const TEXT_ALLOWANCE_BYTES = 64 * 1024 * 1024;

/** The reason a site does not fit in one zip, or null. Used by the page and by the download. */
export function sizeProblem(summary: {
  posts: number;
  media: number;
  mediaBytes: number;
}): string | null {
  const reason = checkZipLimits(
    4 + summary.posts * 2 + summary.media + 1,
    summary.mediaBytes + TEXT_ALLOWANCE_BYTES,
  );
  return reason
    ? `This site has ${reason}, which is too much for one zip. Downloading in parts is not built yet.`
    : null;
}

const MEDIA_ID = /\/media\/(med_[0-9A-Za-z]{24})/g;
const EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/gif": "gif",
  "image/webp": "webp",
};

/** The file a picture gets in the zip. Made from the ID, never from the name the writer gave it. */
export function mediaFile(item: { id: string; contentType: string }): string {
  return `media/${item.id}.${EXTENSIONS[item.contentType] ?? "bin"}`;
}

/** A slug as a file name. Slugs are already tame, but the zip must be safe whatever is stored. */
function safeName(slug: string): string {
  const clean = slug.replace(/[^A-Za-z0-9._-]/g, "-").replace(/^\.+/, "-");
  return clean.slice(0, 100) || "post";
}

const iso = (date: Date | null) => (date ? date.toISOString() : null);

/** Words in double quotes that YAML and JSON both read the same way. */
const quote = (value: string) => JSON.stringify(value);

/**
 * The post as Markdown with a small header (YAML front matter). Picture addresses point at the
 * files in the zip, so the page reads right after the zip is opened, with no account.
 */
export function postMarkdown(post: ExportPost, files: Map<string, string>): string {
  const rewrite = (text: string) =>
    text.replace(MEDIA_ID, (whole, id: string) => {
      const file = files.get(id);
      return file ? `../${file}` : whole;
    });
  const cover = post.coverMediaId ? files.get(post.coverMediaId) : undefined;
  const lines = [
    "---",
    `title: ${quote(post.title)}`,
    ...(post.subtitle ? [`subtitle: ${quote(post.subtitle)}`] : []),
    `slug: ${quote(post.slug)}`,
    `kind: ${post.kind}`,
    `status: ${post.status}`,
    ...(post.deletedAt ? ["in_trash: true"] : []),
    `created_at: ${post.createdAt.toISOString()}`,
    `updated_at: ${post.updatedAt.toISOString()}`,
    ...(post.publishedAt ? [`published_at: ${post.publishedAt.toISOString()}`] : []),
    ...(post.scheduledAt ? [`scheduled_at: ${post.scheduledAt.toISOString()}`] : []),
    ...(post.author ? [`author: ${quote(post.author)}`] : []),
    ...(post.category ? [`category: ${quote(post.category)}`] : []),
    ...(post.tags.length > 0 ? [`tags: [${post.tags.map(quote).join(", ")}]`] : []),
    ...(cover ? [`cover: ${quote(`../${cover}`)}`] : []),
    ...(post.seoTitle ? [`seo_title: ${quote(post.seoTitle)}`] : []),
    ...(post.seoDescription ? [`seo_description: ${quote(post.seoDescription)}`] : []),
    ...(post.emailSubject ? [`email_subject: ${quote(post.emailSubject)}`] : []),
    ...(post.emailPreview ? [`email_preview: ${quote(post.emailPreview)}`] : []),
    "---",
    "",
  ];
  let body = "";
  try {
    body = rewrite(renderMarkdown(JSON.parse(post.content)));
  } catch {
    // A post whose text cannot be read still has its JSON file. The Markdown holds the header only.
  }
  return `${lines.join("\n")}${body}\n`;
}

/** The post with every field, and its text as the Tiptap JSON we store. Picture addresses are untouched. */
export function postJson(post: ExportPost): string {
  let content: unknown = post.content;
  try {
    content = JSON.parse(post.content);
  } catch {
    // Kept as the stored text.
  }
  return `${JSON.stringify(
    {
      id: post.id,
      kind: post.kind,
      title: post.title,
      subtitle: post.subtitle,
      slug: post.slug,
      status: post.status,
      delivery: post.delivery,
      inTrash: post.deletedAt !== null,
      createdAt: iso(post.createdAt),
      updatedAt: iso(post.updatedAt),
      publishedAt: iso(post.publishedAt),
      scheduledAt: iso(post.scheduledAt),
      author: post.author,
      category: post.category,
      tags: post.tags,
      coverMediaId: post.coverMediaId || null,
      seoTitle: post.seoTitle,
      seoDescription: post.seoDescription,
      emailSubject: post.emailSubject,
      emailPreview: post.emailPreview,
      content,
    },
    null,
    2,
  )}\n`;
}

function readme(siteName: string, summary: ExportSummary, madeAt: Date): string {
  return `${siteName}: everything you published, in open files
Made on ${madeAt.toISOString().slice(0, 10)}. You can open every file here without AltPress or an account.

What is inside

posts/ and pages/
  One .md file and one .json file for each post or page.
  The .md file is the text as Markdown, with a small header at the top (title, dates, tags and more).
  Pictures point at the files in the media folder.
  The .json file has every field, and the text in the format AltPress stores it in.
  Drafts and posts in the trash are here too. The header says which ones (status, in_trash).

media/
  Every picture you uploaded, as a file named after its ID.

media.json
  For each picture: its file name here, the name it had when you uploaded it, its type, size and shape.

subscribers.csv
  Every subscriber of every status, with their email address. Open it in any spreadsheet.
  The last column says if they agreed to reading insights.
  Keep this file private. It holds your readers' email addresses.

topics.json
  The kinds of email your readers can choose.

Counts: ${summary.posts} posts and pages, ${summary.media} pictures, ${summary.subscribers} subscribers.
`;
}

async function* subscriberChunks(db: Db, actor: Actor): AsyncGenerator<Uint8Array> {
  const encoder = new TextEncoder();
  yield encoder.encode(csvLine(SUBSCRIBER_CSV_HEADER));
  let cursor: string | null = null;
  do {
    const page = await exportSubscribersPage(db, actor, cursor);
    if (page.text) yield encoder.encode(page.text);
    cursor = page.nextCursor;
  } while (cursor);
}

async function* files(
  db: Db,
  bucket: R2Bucket,
  actor: Actor,
  siteName: string,
  summary: ExportSummary,
  now: Date,
  options: ExportOptions,
): AsyncGenerator<ZipFile> {
  const pictures: ExportMedia[] = await listExportMedia(db, actor, options);
  const fileOf = new Map(pictures.map((picture) => [picture.id, mediaFile(picture)]));

  yield { name: "README.txt", data: readme(siteName, summary, now), modified: now };
  yield {
    name: "media.json",
    data: `${JSON.stringify(
      pictures.map((picture) => ({
        id: picture.id,
        file: fileOf.get(picture.id),
        originalName: picture.filename,
        contentType: picture.contentType,
        size: picture.size,
        width: picture.width,
        height: picture.height,
        createdAt: picture.createdAt.toISOString(),
      })),
      null,
      2,
    )}\n`,
    modified: now,
  };
  yield {
    name: "topics.json",
    data: `${JSON.stringify(
      (await listTopics(db, actor)).map((topic) => ({
        name: topic.name,
        description: topic.description,
        defaultSubscription: topic.defaultSubscription,
        createdAt: topic.createdAt.toISOString(),
      })),
      null,
      2,
    )}\n`,
    modified: now,
  };
  yield { name: "subscribers.csv", data: subscriberChunks(db, actor), modified: now };

  const used = new Set<string>();
  for await (const post of exportPosts(db, actor, options)) {
    const folder = post.kind === "page" ? "pages" : "posts";
    let base = `${folder}/${safeName(post.slug)}`;
    // Two slugs can look the same once made safe. The ID keeps the names apart.
    if (used.has(base)) base = `${base}-${post.id}`;
    used.add(base);
    yield { name: `${base}.md`, data: postMarkdown(post, fileOf), modified: post.updatedAt };
    yield { name: `${base}.json`, data: postJson(post), modified: post.updatedAt };
  }

  const missing: string[] = [];
  for (const picture of pictures) {
    const object = await bucket.get(mediaKey(picture.id));
    if (!object) {
      missing.push(picture.id);
      continue;
    }
    yield {
      name: mediaFile(picture),
      data: object.body as ReadableStream<Uint8Array>,
      modified: picture.createdAt,
    };
  }
  if (missing.length > 0) {
    yield {
      name: "missing-pictures.txt",
      data: `These pictures are in your database, but their files were not found in storage:\n${missing.join("\n")}\n`,
      modified: now,
    };
  }
}

/** The whole export as a zip stream. Reads one file at a time, so it never holds the site in memory. */
export function siteZip(
  db: Db,
  bucket: R2Bucket,
  actor: Actor,
  siteName: string,
  summary: ExportSummary,
  now: Date = new Date(),
  options: ExportOptions = {},
): ReadableStream<Uint8Array> {
  return zipStream(files(db, bucket, actor, siteName, summary, now, options));
}
