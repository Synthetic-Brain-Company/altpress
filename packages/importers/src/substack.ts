import { parseCsv } from "./csv";
import { listZip, readZipText, type ZipEntry, ZipReadError } from "./zip-read";

/**
 * Substack's export zip: `posts.csv` lists every post, and `posts/{post_id}.html` holds each one.
 * Only the posts are read here. Subscribers, comments and the rest of the zip are not touched.
 */

export interface SubstackPost {
  /** Substack's own ID, like `123456.my-first-post`. It keeps a second import from making copies. */
  sourceId: string;
  /** The last part of the old address (`/p/my-first-post`). */
  slug: string;
  title: string;
  subtitle: string;
  /** `newsletter` or `podcast`. */
  kind: string;
  isPublished: boolean;
  /** `everyone`, `only_paid` and so on. Shown to the writer. It does not change the import. */
  audience: string;
  /** The date on Substack as an ISO text, or null for a draft. */
  date: string | null;
  /** The name of the HTML file in the zip. */
  file: string;
}

export interface SubstackExport {
  posts: SubstackPost[];
  /** Posts that are not imported: notes and threads, and posts with no file in the zip. */
  skipped: { title: string; reason: string }[];
  /** The HTML of one post. It is untrusted: send it to the server, which cleans it. */
  html: (post: SubstackPost) => Promise<string>;
}

const IMPORTED_KINDS = new Set(["newsletter", "podcast"]);

function dateOf(value: string): string | null {
  if (value.trim() === "") return null;
  const time = new Date(value);
  return Number.isNaN(time.getTime()) ? null : time.toISOString();
}

/** Reads the list of posts. It reads `posts.csv` only, not the posts themselves. */
export async function listSubstackPosts(file: Blob): Promise<SubstackExport> {
  const entries = await listZip(file);
  const csv = entries.find((entry) => entry.name === "posts.csv");
  if (!csv) {
    throw new ZipReadError("This is not a Substack export. The file posts.csv is missing.");
  }
  const rows = parseCsv(await readZipText(file, csv));
  const header = rows[0]?.map((name) => name.trim().toLowerCase()) ?? [];
  const column = (name: string) => header.indexOf(name);
  const at = {
    id: column("post_id"),
    date: column("post_date"),
    published: column("is_published"),
    kind: column("type"),
    audience: column("audience"),
    title: column("title"),
    subtitle: column("subtitle"),
  };
  if (at.id < 0 || at.title < 0) {
    throw new ZipReadError("This is not a Substack export. The list of posts has no post_id.");
  }
  const files = new Map<string, ZipEntry>(entries.map((entry) => [entry.name, entry]));
  const posts: SubstackPost[] = [];
  const skipped: SubstackExport["skipped"] = [];
  for (const row of rows.slice(1)) {
    const cell = (index: number) => (index < 0 ? "" : (row[index] ?? "").trim());
    const sourceId = cell(at.id);
    if (sourceId === "") continue;
    const title = cell(at.title) || "Untitled";
    const kind = cell(at.kind).toLowerCase() || "newsletter";
    const name = `posts/${sourceId}.html`;
    if (!IMPORTED_KINDS.has(kind)) {
      skipped.push({ title, reason: `It is a ${kind}, not a post.` });
    } else if (!files.has(name)) {
      skipped.push({ title, reason: "Its file is not in the zip." });
    } else {
      posts.push({
        sourceId,
        slug: sourceId.includes(".") ? sourceId.slice(sourceId.indexOf(".") + 1) : sourceId,
        title,
        subtitle: cell(at.subtitle),
        kind,
        isPublished: cell(at.published).toLowerCase() === "true",
        audience: cell(at.audience) || "everyone",
        date: dateOf(cell(at.date)),
        file: name,
      });
    }
  }
  const html = async (post: SubstackPost) => {
    const entry = files.get(post.file);
    if (!entry) throw new ZipReadError("This post is not in the zip.");
    return readZipText(file, entry);
  };
  return { posts, skipped, html };
}
