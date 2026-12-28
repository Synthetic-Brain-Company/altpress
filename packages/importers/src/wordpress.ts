import { wordpressHtml } from "./wp-html";
import { child, childText, parseXml, type XmlElement, XmlReadError, xmlElements } from "./xml";

/**
 * WordPress's export file (WXR): one XML file with a `<channel>` and an `<item>` for each post,
 * page, picture and menu entry. Posts and pages are imported. The file is read one item at a time.
 */

export interface WordpressSite {
  title: string;
  /** The site's address as the file gives it. */
  url: string;
  /** The host of that address, with no `www.` at the start. Pictures are copied from here only. */
  host: string;
}

export interface WordpressPost {
  /** WordPress's own ID for the post. */
  sourceId: string;
  /** A `page` is an About or Contact page. It comes in as a page, with no tags or category. */
  type: "post" | "page";
  title: string;
  slug: string;
  /** The path of the old address (`/2020/05/my-post/`), or an empty text when it has none. */
  path: string;
  /** The date on WordPress, as an ISO text, or null. */
  date: string | null;
  /** `publish`, `draft`, `pending`, `future` or `private`. */
  status: string;
  tags: string[];
  /** The first category that is not "Uncategorized", or null. */
  category: string | null;
  html: string;
}

export type WordpressListed = Omit<WordpressPost, "html">;

export interface WordpressList {
  site: WordpressSite;
  posts: WordpressListed[];
  /** Things that are not imported and that the writer may want to know about. */
  skipped: { title: string; reason: string }[];
}

type Event =
  | { kind: "site"; site: WordpressSite }
  | { kind: "post"; post: WordpressPost }
  | { kind: "skip"; title: string; reason: string };

/** Most skipped items that are listed. The rest are counted but not named. */
const MAX_SKIPPED_LISTED = 200;

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "";
  }
}

function readSite(head: string): WordpressSite {
  if (!/<wp:wxr_version>|xmlns:wp=/.test(head)) {
    throw new XmlReadError("This is not a WordPress export file. Export from Tools, then Export.");
  }
  const find = (name: string) =>
    new RegExp(`<${name}>\\s*(?:<!\\[CDATA\\[)?\\s*([^<\\]\\s]+)`).exec(head)?.[1] ?? "";
  const url = find("wp:base_blog_url") || find("wp:base_site_url") || find("link");
  const host = hostOf(url);
  if (!host) throw new XmlReadError("This export does not say which site it is from.");
  const title = /<title>\s*(?:<!\[CDATA\[)?([^<\]]*)/.exec(head)?.[1]?.trim() ?? "";
  return { title, url, host };
}

function pathOf(link: string): string {
  try {
    const url = new URL(link);
    // A plain permalink (`/?p=12`) has no path of its own to keep.
    return url.search !== "" ? "" : decodeURIComponent(url.pathname);
  } catch {
    return "";
  }
}

function dateOf(item: XmlElement): string | null {
  const gmt = childText(item, "wp:post_date_gmt");
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(gmt) && !gmt.startsWith("0000")) {
    return `${gmt.replace(" ", "T")}.000Z`;
  }
  return null;
}

function readItem(item: XmlElement): Event | null {
  const type = childText(item, "wp:post_type");
  const status = childText(item, "wp:status");
  const title = childText(item, "title") || "Untitled";
  // Pictures, menu entries, revisions and drafts that WordPress made by itself are not content.
  if (
    ["attachment", "nav_menu_item", "revision", "custom_css", "customize_changeset"].includes(type)
  ) {
    return null;
  }
  if (status === "auto-draft" || status === "inherit") return null;
  if (type !== "post" && type !== "page")
    return { kind: "skip", title, reason: `It is a "${type}", not a post.` };
  if (status === "trash") return { kind: "skip", title, reason: "It is in the WordPress trash." };
  const sourceId = childText(item, "wp:post_id");
  if (sourceId === "") return { kind: "skip", title, reason: "It has no ID." };

  const tags: string[] = [];
  let category: string | null = null;
  for (const term of item.children.filter((element) => element.name === "category")) {
    const name = term.text.trim();
    const domain = term.attrs.get("domain");
    if (name === "") continue;
    // A page has no tags or category here, even if a plugin gave it some.
    if (type === "page") break;
    if (domain === "post_tag") tags.push(name);
    else if (domain === "category" && !category && term.attrs.get("nicename") !== "uncategorized") {
      category = name;
    }
  }
  const link = childText(item, "link");
  let slug = childText(item, "wp:post_name");
  try {
    slug = decodeURIComponent(slug);
  } catch {
    // Keep the text as it is.
  }
  return {
    kind: "post",
    post: {
      sourceId,
      type,
      title,
      slug,
      path: pathOf(link),
      date: dateOf(item),
      status,
      tags,
      category,
      html: wordpressHtml(child(item, "content:encoded")?.text ?? ""),
    },
  };
}

/** Reads the file once, from the start: the site, then each post or each thing that is left out. */
async function* readWordpress(file: Blob): AsyncGenerator<Event> {
  for await (const part of xmlElements(file, "item")) {
    if ("head" in part) {
      yield { kind: "site", site: readSite(part.head) };
      continue;
    }
    const item = parseXml(part.element);
    const event = item ? readItem(item) : null;
    if (event) yield event;
  }
}

/** The posts, with their text, one at a time. Read the file again for this, after `listWordpress`. */
export async function* wordpressPosts(file: Blob): AsyncGenerator<WordpressPost> {
  for await (const event of readWordpress(file)) {
    if (event.kind === "post") yield event.post;
  }
}

/** Reads the whole file once and keeps only what is needed to show it: no post text. */
export async function listWordpress(file: Blob): Promise<WordpressList> {
  let site: WordpressSite | null = null;
  const posts: WordpressListed[] = [];
  const skipped: WordpressList["skipped"] = [];
  let unlisted = 0;
  for await (const event of readWordpress(file)) {
    if (event.kind === "site") site = event.site;
    else if (event.kind === "post") {
      const { html: _html, ...listed } = event.post;
      posts.push(listed);
    } else if (skipped.length < MAX_SKIPPED_LISTED) {
      skipped.push({ title: event.title, reason: event.reason });
    } else unlisted += 1;
  }
  if (!site) throw new XmlReadError("This is not a WordPress export file.");
  if (unlisted > 0)
    skipped.push({ title: `${unlisted} more`, reason: "They are left out for the same reasons." });
  return { site, posts, skipped };
}
