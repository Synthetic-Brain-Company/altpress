import type { PublicPost, PublicPostSummary, SiteDesign } from "@altpress/core";
import { escapeMarkdown, renderMarkdown } from "@altpress/editor";

/**
 * Headers for every page a reader sees. The reader site sends no JavaScript, so the policy allows
 * none: even if bad markup got through, nothing could run. Pages are not cached yet (the edge cache
 * and the content version come later), so a post that is taken down disappears at once.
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

/** A post as Markdown, for `/{slug}.md`. */
export function postMarkdown(post: PublicPost): string {
  const parts = [`# ${escapeMarkdown(post.title)}`];
  if (post.subtitle) parts.push(`*${escapeMarkdown(post.subtitle)}*`);
  parts.push(`Published ${post.publishedAt.toISOString().slice(0, 10)}`);
  const body = renderMarkdown(post.content);
  if (body) parts.push(body);
  return `${parts.join("\n\n")}\n`;
}

/** `/llms.txt`: the site and its live posts, as Markdown links to the Markdown pages. */
export function llmsText(
  site: { siteName: string },
  design: Pick<SiteDesign, "tagline">,
  posts: PublicPostSummary[],
  origin: string,
): string {
  const lines = [`# ${escapeMarkdown(site.siteName)}`, ""];
  if (design.tagline) lines.push(`> ${escapeMarkdown(design.tagline)}`, "");
  lines.push("## Posts", "");
  for (const post of posts) {
    const note = post.subtitle ? `: ${escapeMarkdown(post.subtitle)}` : "";
    lines.push(`- [${escapeMarkdown(post.title)}](${origin}/${post.slug}.md)${note}`);
  }
  return `${lines.join("\n")}\n`;
}
