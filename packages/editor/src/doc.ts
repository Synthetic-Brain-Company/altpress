/**
 * A Tiptap document is plain JSON. These helpers read it without trusting it: a post may come from
 * an import or an agent, so any value can be missing, the wrong type or nested far too deep.
 */

export interface Mark {
  type: string;
  attrs: Record<string, unknown>;
}

export interface Node {
  type: string;
  attrs: Record<string, unknown>;
  marks: Mark[];
  text: string | null;
  content: Node[];
}

/** Deeper than any real post. Anything below this is dropped, so a hostile post cannot blow the stack. */
export const MAX_DEPTH = 24;

function record(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

/** Turns any value into a clean node tree. Things that do not fit the shape are left out. */
export function readNode(value: unknown, depth = 0): Node | null {
  const raw = record(value);
  if (typeof raw.type !== "string" || depth > MAX_DEPTH) return null;
  const marks: Mark[] = [];
  if (Array.isArray(raw.marks)) {
    for (const item of raw.marks) {
      const mark = record(item);
      if (typeof mark.type === "string") marks.push({ type: mark.type, attrs: record(mark.attrs) });
    }
  }
  const content: Node[] = [];
  if (Array.isArray(raw.content)) {
    for (const item of raw.content) {
      const child = readNode(item, depth + 1);
      if (child) content.push(child);
    }
  }
  return {
    type: raw.type,
    attrs: record(raw.attrs),
    marks,
    text: typeof raw.text === "string" ? raw.text : null,
    content,
  };
}

/** The top of a post. Anything that is not a document gives an empty one. */
export function readDoc(value: unknown): Node {
  const node = readNode(value);
  return node && node.type === "doc"
    ? node
    : { type: "doc", attrs: {}, marks: [], text: null, content: [] };
}

/**
 * The only web addresses a link may have: http, https and mailto, a path from the site's own root
 * (`/about`), or a place on the same page (`#top`). Anything else (`javascript:`, `data:`, and
 * tricks with spaces or control characters) gives null, and the link is dropped.
 */
export function safeUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const url = value.trim();
  if (url === "" || url.length > 2000) return null;
  // biome-ignore lint/suspicious/noControlCharactersInRegex: this is the check for them.
  if (/[\u0000-\u0020\u007f-\u009f\\]/.test(url)) return null;
  if (/^(https?:\/\/|mailto:)[^/\s]/i.test(url)) return url;
  if (url.startsWith("/") && !url.startsWith("//")) return url;
  if (url.startsWith("#") && url.length > 1) return url;
  return null;
}

/**
 * The only address a picture may have: one of our own uploads, `/media/med_` and 24 letters or
 * digits. No outside address is allowed. A picture on another site would tell that site who reads
 * the post, and a made-up address could point anywhere. Anything else gives null, and the picture
 * is dropped.
 */
export function mediaSrc(value: unknown): string | null {
  return typeof value === "string" && /^\/media\/med_[0-9A-Za-z]{24}$/.test(value) ? value : null;
}

/** A picture's size in pixels, or null when it is not a believable whole number. */
export function pixels(value: unknown): number | null {
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 && n <= 20_000 ? n : null;
}

/** The words that describe a picture to someone who cannot see it. Short and on one line. */
export function altText(value: unknown): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, 500) : "";
}

/** The widths a reader's browser may ask for: `/media/{id}?w=800`. Any other width is refused. */
export const IMAGE_WIDTHS = [400, 800, 1200, 1600] as const;

/**
 * The width of the copy that goes in an email (D-139). The email column is 600 pixels, so twice that
 * is sharp on a high-density screen. It must be one of `IMAGE_WIDTHS`.
 */
export const EMAIL_IMAGE_WIDTH = 1200;

/**
 * The address of a picture's copy for an email, or null when the original should stay: the picture
 * is not wider than `EMAIL_IMAGE_WIDTH`, or its width is not known. `type=same` asks the picture
 * route to keep the file type (JPEG stays JPEG), because some email programs cannot show WebP.
 */
export function emailImageSrc(src: string, width: number | null): string | null {
  return width !== null && width > EMAIL_IMAGE_WIDTH
    ? `${src}?w=${EMAIL_IMAGE_WIDTH}&type=same`
    : null;
}

/** How wide a picture is drawn on the reader site: the column, or the whole screen on a phone. */
export const IMAGE_SIZES = "(min-width: 700px) 632px, 100vw";

/**
 * The `srcset` for one of our pictures: each allowed width below the picture's own width, then the
 * original at its own width. A picture is never made bigger than it is. It gives null when no
 * smaller copy would help (or the width is not known).
 */
export function imageSrcset(src: string, width: number | null): string | null {
  const smaller = IMAGE_WIDTHS.filter((candidate) => candidate < (width ?? 0));
  if (smaller.length === 0) return null;
  return [...smaller.map((w) => `${src}?w=${w} ${w}w`), `${src} ${width}w`].join(", ");
}
