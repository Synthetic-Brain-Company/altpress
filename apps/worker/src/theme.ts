import type { MenuItem, PublicPost, PublicPostSummary, SiteDesign } from "@altpress/core";
import { IMAGE_SIZES, imageSrcset, renderText } from "@altpress/editor";
import { concrete } from "@altpress/theme-concrete";
import archivo from "@altpress/theme-concrete/fonts/archivo.woff2?url";
import archivoBlack from "@altpress/theme-concrete/fonts/archivo-black.woff2?url";
import jetbrainsMono from "@altpress/theme-concrete/fonts/jetbrains-mono.woff2?url";
import type { PostRowView, PostView, SiteView, Theme } from "@altpress/theme-kit";
import { margin } from "@altpress/theme-margin";
import inter from "@altpress/theme-margin/fonts/inter.woff2?url";
import serif from "@altpress/theme-margin/fonts/source-serif-4.woff2?url";
import serifItalic from "@altpress/theme-margin/fonts/source-serif-4-italic.woff2?url";
import { dateText } from "./reader";

/** The themes that are built (D-149, D-150). Margin is the default. */
const THEMES: Record<SiteDesign["readerTheme"], Theme> = { margin, concrete };

/** The theme the owner chose. */
export function themeFor(design: Pick<SiteDesign, "readerTheme">): Theme {
  return THEMES[design.readerTheme];
}

/** Where the font files are served from: the site's own address, never another domain. */
const FONT_URLS: Record<string, string> = {
  "source-serif-4.woff2": serif,
  "source-serif-4-italic.woff2": serifItalic,
  "inter.woff2": inter,
  "archivo-black.woff2": archivoBlack,
  "archivo.woff2": archivo,
  "jetbrains-mono.woff2": jetbrainsMono,
};

/** The chosen theme's CSS, for this site's accent. Concrete ignores the accent. */
export function themeCss(design: Pick<SiteDesign, "readerTheme" | "accent">): string {
  return themeFor(design).css({ fontUrls: FONT_URLS, accent: design.accent });
}

export function siteView(
  site: { siteName: string },
  design: Pick<SiteDesign, "tagline" | "showSignup" | "headings">,
  current: SiteView["current"] = "other",
  menu: MenuItem[] = [],
): SiteView {
  return {
    name: site.siteName,
    tagline: design.tagline,
    current,
    showSignup: design.showSignup,
    headings: design.headings,
    menu: menu.map((item) => ({ name: item.label, href: `/${item.slug}` })),
  };
}

/** One post in a list. The summary is the subtitle, or the search snippet when `summaryHtml` is given. */
export function rowView(
  post: Pick<PublicPostSummary, "slug" | "title" | "publishedAt"> & {
    subtitle?: string;
    category?: { name: string; slug: string } | null;
  },
  extra: { summaryHtml?: string } = {},
): PostRowView {
  return {
    href: `/${post.slug}`,
    title: post.title,
    summary: post.subtitle ?? "",
    summaryHtml: extra.summaryHtml,
    dateIso: post.publishedAt.toISOString(),
    dateText: dateText(post.publishedAt),
    category: post.category
      ? { name: post.category.name, href: `/category/${encodeURIComponent(post.category.slug)}` }
      : undefined,
  };
}

const WORDS_PER_MINUTE = 230;

/** A post for the theme. `bodyHtml` is the safe HTML the editor made from the post. */
export function postView(
  post: PublicPost,
  bodyHtml: string,
  options: { readingTime: boolean },
): PostView {
  const cover = post.cover
    ? (() => {
        const srcset = imageSrcset(post.cover.url, post.cover.width);
        return {
          src: post.cover.url,
          srcset: srcset ?? undefined,
          sizes: srcset ? IMAGE_SIZES : undefined,
          width: post.cover.width,
          height: post.cover.height,
        };
      })()
    : undefined;
  const words = renderText(post.content).split(/\s+/).filter(Boolean).length;
  return {
    title: post.title,
    subtitle: post.subtitle ?? "",
    cover,
    authorName: post.author?.name,
    category: post.category
      ? { name: post.category.name, href: `/category/${encodeURIComponent(post.category.slug)}` }
      : undefined,
    dateIso: post.publishedAt.toISOString(),
    dateText: dateText(post.publishedAt),
    readingMinutes: options.readingTime
      ? Math.max(1, Math.round(words / WORDS_PER_MINUTE))
      : undefined,
    tags: post.tags.map((tag) => ({
      name: tag.name,
      href: `/tag/${encodeURIComponent(tag.slug)}`,
    })),
    bodyHtml,
  };
}
