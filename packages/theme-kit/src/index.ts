/**
 * The small kit every reader theme builds on (D-149). It holds the plain objects the app gives a
 * theme, the shape of a theme, and two helpers: one to escape text and one to check contrast.
 * It imports nothing, so a theme never needs an AltPress package. MIT licence.
 */

/** Text for the inside of an HTML tag or a quoted attribute. */
export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
}

/** A colour as `#rrggbb`. */
export type Hex = `#${string}`;

function channel(value: number): number {
  const unit = value / 255;
  return unit <= 0.03928 ? unit / 12.92 : ((unit + 0.055) / 1.055) ** 2.4;
}

function luminance(colour: Hex): number {
  if (!/^#[0-9a-fA-F]{6}$/.test(colour)) throw new Error(`Not a #rrggbb colour: ${colour}`);
  const [red, green, blue] = [1, 3, 5].map((start) =>
    channel(Number.parseInt(colour.slice(start, start + 2), 16)),
  ) as [number, number, number];
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

/** The WCAG contrast ratio of two colours, from 1 (the same) to 21 (black on white). */
export function contrastRatio(foreground: Hex, background: Hex): number {
  const a = luminance(foreground);
  const b = luminance(background);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

/** The least contrast for normal text and for button text (WCAG AA). */
export const MIN_TEXT_CONTRAST = 4.5;

/** One colour for light mode and one for dark mode. */
export interface ColourPair {
  light: Hex;
  dark: Hex;
}

/** A link with its visible words. */
export interface LinkView {
  name: string;
  href: string;
}

/** The site, as every page of a theme draws it in its header and footer. */
export interface SiteView {
  name: string;
  /** One line about the writer or the site. May be empty. */
  tagline: string;
  /** Which menu link to mark as the current page. */
  current: "home" | "search" | "other";
  /** Show the Subscribe link in the header and the sign-up box on the pages that have one. */
  showSignup: boolean;
  /** The face for titles: the theme's serif, or its sans. */
  headings: "serif" | "sans";
  /** Pages the owner put in the menu (D-168). They follow Home and Search. May be left out. */
  menu?: LinkView[];
}

/** One post in a list: on the home page, in a category or tag, or in search results. */
export interface PostRowView {
  href: string;
  title: string;
  /** The subtitle, or a search snippet. May be empty. */
  summary: string;
  /** The summary as finished HTML, when it holds marked words. Escaped by the app. Wins over `summary`. */
  summaryHtml?: string;
  dateIso: string;
  dateText: string;
  category?: LinkView;
}

/** A picture at the top of a post. The app makes the smaller copies. */
export interface CoverView {
  src: string;
  srcset?: string;
  sizes?: string;
  width: number;
  height: number;
}

/** A post or a page such as About. `bodyHtml` is finished and safe: the app made it from the post. */
export interface PostView {
  title: string;
  subtitle: string;
  cover?: CoverView;
  authorName?: string;
  category?: LinkView;
  dateIso: string;
  dateText: string;
  /** Shown only when the owner turned reading time on. */
  readingMinutes?: number;
  tags: LinkView[];
  bodyHtml: string;
}

/** A list page: the home page, one category or one tag. */
export interface ListView {
  heading: string;
  /** A line under the heading. May be empty. */
  intro: string;
  rows: PostRowView[];
  /** The address of the next page of older posts, when there is one. */
  olderHref?: string;
}

export interface SearchView {
  query: string;
  /** Null before anything is searched for. */
  hitCount: number | null;
  rows: PostRowView[];
}

/** The accent choices on the Site design screen. A theme decides what each one looks like. */
export type AccentName = "indigo" | "teal" | "red" | "brown" | "ink";

export interface RenderOptions {
  /** Where the font files are, by file name. The app serves them from the site's own address. */
  fontUrls: Record<string, string>;
  /** The owner's choice. A theme may ignore it. */
  accent: AccentName;
}

/**
 * What a theme gives the app. Every page function returns the finished inside of `<body>`: header,
 * main part and footer. The app keeps the `<head>`, the security headers, the cache and the
 * picture sizes. A theme adds its CSS and fonts.
 */
export interface Theme {
  id: string;
  name: string;
  /** The names of the font files the CSS refers to, so the app can find their addresses. */
  fontFiles: readonly string[];
  css(options: RenderOptions): string;
  home(site: SiteView, view: ListView): string;
  post(site: SiteView, view: PostView): string;
  listing(site: SiteView, view: ListView): string;
  search(site: SiteView, view: SearchView): string;
  notFound(site: SiteView): string;
  /** A plain message page: the sign-up steps and the email choices. `bodyHtml` is finished and safe. */
  message(site: SiteView, title: string, bodyHtml: string): string;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** A short date like "18 Dec 2026" from an ISO date, in UTC like the app's own dates. Falls back to the text given. */
export function shortDate(iso: string, fallback = ""): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return fallback;
  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}
