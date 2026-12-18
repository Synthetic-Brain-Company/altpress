import type { PublicPost, PublicPostSummary, SiteDesign } from "@altpress/core";
import { escapeMarkdown, excerpt, renderHtml, renderMarkdown } from "@altpress/editor";

/**
 * Headers for every page a reader sees. The reader site sends no JavaScript, so the policy allows
 * none: even if bad markup got through, nothing could run. A page says `no-store` here. The edge
 * cache (`edge-cache.ts`) replaces that for a plain 200 answer, and the content version makes a
 * post that is taken down disappear within about 5 seconds.
 */
export const READER_HEADERS: Record<string, string> = {
  "content-security-policy":
    "default-src 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' https:; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "cache-control": "no-store",
};

/** The site's own address, from SITE_URL. Never from the request, so a forged Host header changes nothing. */
export function siteOrigin(siteUrl: string | undefined): string {
  try {
    return new URL(siteUrl ?? "").origin;
  } catch {
    return "";
  }
}

const ACCENTS: Record<SiteDesign["accent"], { light: string; dark: string }> = {
  indigo: { light: "#4845ca", dark: "#a3a1ff" },
  teal: { light: "#007c77", dark: "#4fd1c9" },
  red: { light: "#a22e2e", dark: "#ff8f86" },
  brown: { light: "#7a4f24", dark: "#d9a874" },
  ink: { light: "#201e1a", dark: "#f0ece6" },
};

export function accentFor(design: Pick<SiteDesign, "accent">) {
  return ACCENTS[design.accent];
}

/** "18 December 2026", in UTC so the same post shows the same date everywhere. */
export function dateText(date: Date): string {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

/**
 * What the head of a post page says about the post. The writer's own search title and description
 * win. Without them the post title and the start of the text are used. The share image is the
 * cover, as a full address, and only when the site's own address is known.
 */
export function postHead(post: PublicPost, siteName: string, origin: string) {
  return {
    title: `${post.seoTitle || post.title} | ${siteName}`,
    description: post.seoDescription || excerpt(post.content) || post.subtitle || undefined,
    image:
      origin && post.cover
        ? { url: `${origin}${post.cover.url}`, width: post.cover.width, height: post.cover.height }
        : undefined,
  };
}

/** A post as Markdown, for `/{slug}.md`. */
export function postMarkdown(post: PublicPost): string {
  const parts = [`# ${escapeMarkdown(post.title)}`];
  if (post.subtitle) parts.push(`*${escapeMarkdown(post.subtitle)}*`);
  parts.push(`Published ${post.publishedAt.toISOString().slice(0, 10)}`);
  const body = renderMarkdown(post.content);
  if (body) parts.push(body);
  return `${parts.join("\n\n")}\n`;
}

/** The tags and categories that have a live post: a name and the address part. */
export interface PublicTerms {
  tags: { name: string; slug: string }[];
  categories: { name: string; slug: string }[];
}

/** `/llms.txt`: the site and its live posts, as Markdown links to the Markdown pages. */
export function llmsText(
  site: { siteName: string },
  design: Pick<SiteDesign, "tagline">,
  posts: PublicPostSummary[],
  origin: string,
  terms: PublicTerms = { tags: [], categories: [] },
): string {
  const lines = [`# ${escapeMarkdown(site.siteName)}`, ""];
  if (design.tagline) lines.push(`> ${escapeMarkdown(design.tagline)}`, "");
  lines.push("## Posts", "");
  for (const post of posts) {
    const note = post.subtitle ? `: ${escapeMarkdown(post.subtitle)}` : "";
    lines.push(`- [${escapeMarkdown(post.title)}](${origin}/${post.slug}.md)${note}`);
  }
  for (const [heading, path, list] of [
    ["Categories", "category", terms.categories],
    ["Tags", "tag", terms.tags],
  ] as const) {
    if (list.length === 0) continue;
    lines.push("", `## ${heading}`, "");
    for (const term of list) {
      lines.push(
        `- [${escapeMarkdown(term.name)}](${origin}/${path}/${encodeURIComponent(term.slug)})`,
      );
    }
  }
  return `${lines.join("\n")}\n`;
}

// Characters that XML 1.0 does not allow at all. They are dropped, never escaped.
// biome-ignore lint/suspicious/noControlCharactersInRegex: this is the check for them.
const XML_FORBIDDEN = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g;

/** Text for the inside of an XML tag or attribute. */
export function escapeXml(text: string): string {
  return text
    .replace(XML_FORBIDDEN, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/** `/robots.txt`: everyone may read the site. The dashboard and the API are not for search engines. */
export function robotsText(origin: string): string {
  return [
    "User-agent: *",
    "Allow: /",
    "Disallow: /admin",
    "Disallow: /api/",
    "",
    `Sitemap: ${origin}/sitemap.xml`,
    "",
  ].join("\n");
}

/** `/sitemap.xml`: the home page, every live post, and each tag and category that has a live post. Drafts and scheduled posts are never in it. */
export function sitemapXml(
  origin: string,
  posts: Pick<PublicPostSummary, "slug" | "publishedAt">[],
  terms: Partial<PublicTerms> = {},
) {
  const urls = [
    `<url><loc>${escapeXml(`${origin}/`)}</loc></url>`,
    ...(terms.categories ?? []).map(
      (term) =>
        `<url><loc>${escapeXml(`${origin}/category/${encodeURIComponent(term.slug)}`)}</loc></url>`,
    ),
    ...(terms.tags ?? []).map(
      (term) =>
        `<url><loc>${escapeXml(`${origin}/tag/${encodeURIComponent(term.slug)}`)}</loc></url>`,
    ),
    ...posts.map(
      (post) =>
        `<url><loc>${escapeXml(`${origin}/${post.slug}`)}</loc><lastmod>${post.publishedAt.toISOString()}</lastmod></url>`,
    ),
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`;
}

/** Puts text in a CDATA block. A `]]>` inside would end the block early, so it is split in two. */
export function cdata(text: string): string {
  return `<![CDATA[${text.replace(XML_FORBIDDEN, "").replace(/]]>/g, "]]]]><![CDATA[>")}]]>`;
}

/** `/rss.xml`: the newest live posts, with their full text as safe HTML. */
export function rssXml(
  site: { siteName: string },
  design: Pick<SiteDesign, "tagline">,
  posts: PublicPost[],
  origin: string,
): string {
  const items = posts.map((post) => {
    const link = `${origin}/${post.slug}`;
    const summary = post.subtitle || excerpt(post.content);
    return [
      "<item>",
      `<title>${escapeXml(post.title)}</title>`,
      `<link>${escapeXml(link)}</link>`,
      `<guid isPermaLink="true">${escapeXml(link)}</guid>`,
      `<pubDate>${post.publishedAt.toUTCString()}</pubDate>`,
      summary ? `<description>${escapeXml(summary)}</description>` : "",
      post.category ? `<category>${escapeXml(post.category.name)}</category>` : "",
      ...post.tags.map((tag) => `<category>${escapeXml(tag.name)}</category>`),
      `<content:encoded>${cdata(renderHtml(post.content))}</content:encoded>`,
      "</item>",
    ]
      .filter(Boolean)
      .join("\n");
  });
  const newest = posts[0];
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:atom="http://www.w3.org/2005/Atom">',
    "<channel>",
    `<title>${escapeXml(site.siteName)}</title>`,
    `<link>${escapeXml(`${origin}/`)}</link>`,
    `<description>${escapeXml(design.tagline || site.siteName)}</description>`,
    `<atom:link href="${escapeXml(`${origin}/rss.xml`)}" rel="self" type="application/rss+xml" />`,
    newest ? `<lastBuildDate>${newest.publishedAt.toUTCString()}</lastBuildDate>` : "",
    ...items,
    "</channel>",
    "</rss>",
    "",
  ]
    .filter((line) => line !== "")
    .join("\n");
}

/**
 * Splits a search snippet into plain pieces. The words that matched sit between U+0001 and U+0002
 * (see `searchPublishedPosts`). Any other control character is dropped. The page prints each piece
 * as text, so a snippet can never add markup.
 */
export function snippetParts(snippet: string): { text: string; hit: boolean }[] {
  const parts: { text: string; hit: boolean }[] = [];
  let hit = false;
  let text = "";
  const flush = () => {
    if (text) parts.push({ text, hit });
    text = "";
  };
  for (const char of snippet) {
    if (char === "\u0001" || char === "\u0002") {
      flush();
      hit = char === "\u0001";
      // biome-ignore lint/suspicious/noControlCharactersInRegex: this is the check for them.
    } else if (!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(char)) {
      text += char;
    }
  }
  flush();
  return parts;
}
