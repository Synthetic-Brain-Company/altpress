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
