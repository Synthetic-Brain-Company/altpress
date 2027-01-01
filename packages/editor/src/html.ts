import {
  altText,
  EMAIL_IMAGE_WIDTH,
  emailImageSrc,
  IMAGE_SIZES,
  imageSrcset,
  type Mark,
  mediaSrc,
  type Node,
  pixels,
  readDoc,
  safeUrl,
} from "./doc";

const ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (char) => ESCAPES[char] ?? char);
}

// The outermost mark first. The link wraps everything, code sits closest to the words.
const MARK_ORDER = ["link", "bold", "italic", "strike", "underline", "code"];

/**
 * For email, where a path like `/about` means nothing. It becomes a full address on the site. A
 * link to a place on the same page (`#top`) goes nowhere in a mail, so it is dropped (null).
 */
function absolute(url: string | null, origin: string | undefined): string | null {
  if (url === null || origin === undefined) return url;
  if (url.startsWith("#")) return null;
  return url.startsWith("/") ? `${origin}${url}` : url;
}

function wrapMark(mark: Mark, inner: string, options: RenderOptions): string {
  switch (mark.type) {
    case "bold":
      return `<strong>${inner}</strong>`;
    case "italic":
      return `<em>${inner}</em>`;
    case "strike":
      return `<s>${inner}</s>`;
    case "underline":
      return `<u>${inner}</u>`;
    case "code":
      return `<code>${inner}</code>`;
    case "link": {
      const href = absolute(safeUrl(mark.attrs.href), options.origin);
      // An unsafe address drops the link. The words stay.
      return href ? `<a href="${escapeHtml(href)}" rel="noopener noreferrer">${inner}</a>` : inner;
    }
    default:
      // A mark we do not know adds no tag.
      return inner;
  }
}

function renderText(node: Node, options: RenderOptions): string {
  let html = escapeHtml(node.text ?? "");
  const marks = [...node.marks].sort(
    (a, b) => MARK_ORDER.indexOf(b.type) - MARK_ORDER.indexOf(a.type),
  );
  // Inner marks are applied first, so the link ends up outside.
  for (const mark of marks) html = wrapMark(mark, html, options);
  return html;
}

function children(node: Node, options: RenderOptions): string {
  return node.content.map((child) => renderNode(child, options)).join("");
}

/** A table cell may span a few columns or rows. Anything else is left off, so no text reaches the tag. */
function span(node: Node): string {
  const one = (name: string, value: unknown) => {
    const n = Number(value);
    return Number.isInteger(n) && n > 1 && n <= 20 ? ` ${name}="${n}"` : "";
  };
  return one("colspan", node.attrs.colspan) + one("rowspan", node.attrs.rowspan);
}

/** The tones a callout can have. Anything else is a note. */
export const CALLOUT_TONES = ["note", "tip", "warning"] as const;

export function calloutTone(value: unknown): (typeof CALLOUT_TONES)[number] {
  return CALLOUT_TONES.find((tone) => tone === value) ?? "note";
}

function renderNode(node: Node, options: RenderOptions): string {
  switch (node.type) {
    case "text":
      return renderText(node, options);
    case "paragraph":
      return `<p>${children(node, options)}</p>`;
    case "heading": {
      // The page title is the h1, so a post heading never goes above h2.
      const raw = Number(node.attrs.level);
      const level = Number.isInteger(raw) ? Math.min(Math.max(raw, 2), 6) : 2;
      return `<h${level}>${children(node, options)}</h${level}>`;
    }
    case "blockquote":
      return `<blockquote>${children(node, options)}</blockquote>`;
    case "bulletList":
      return `<ul>${children(node, options)}</ul>`;
    case "orderedList": {
      const start = Number(node.attrs.start);
      const attr =
        Number.isInteger(start) && start > 1 && start < 100000 ? ` start="${start}"` : "";
      return `<ol${attr}>${children(node, options)}</ol>`;
    }
    case "listItem":
      return `<li>${children(node, options)}</li>`;
    case "taskList":
      return `<ul data-task-list>${children(node, options)}</ul>`;
    case "taskItem": {
      const done = node.attrs.checked === true;
      const sign = `<span role="img" aria-label="${done ? "Done" : "Not done"}">${done ? "☑" : "☐"}</span>`;
      const [first, ...rest] = node.content;
      // The sign sits in the first line of the item, so it needs no style to stay beside the words.
      const head =
        first?.type === "paragraph"
          ? `<p>${sign} ${children(first, options)}</p>`
          : `<p>${sign}</p>${first ? renderNode(first, options) : ""}`;
      const tail = rest.map((child) => renderNode(child, options)).join("");
      return `<li data-checked="${done}">${head}${tail}</li>`;
    }
    case "table":
      return `<div data-table><table><tbody>${children(node, options)}</tbody></table></div>`;
    case "tableRow":
      return `<tr>${children(node, options)}</tr>`;
    case "tableHeader":
      return `<th scope="col"${span(node)}>${children(node, options)}</th>`;
    case "tableCell":
      return `<td${span(node)}>${children(node, options)}</td>`;
    case "callout": {
      const tone = calloutTone(node.attrs.tone);
      const label = `${tone.charAt(0).toUpperCase()}${tone.slice(1)}`;
      return `<aside role="note" data-callout="${tone}"><p><strong>${label}</strong></p>${children(node, options)}</aside>`;
    }
    case "codeBlock":
      return `<pre><code>${escapeHtml(node.content.map((child) => child.text ?? "").join(""))}</code></pre>`;
    case "hardBreak":
      return "<br>";
    case "horizontalRule":
      return "<hr>";
    case "image": {
      const path = mediaSrc(node.attrs.src);
      // A picture with an address that is not one of our uploads is left out.
      if (!path) return "";
      const base = options.origin ? `${options.origin}${path}` : path;
      const width = pixels(node.attrs.width);
      const height = pixels(node.attrs.height);
      // In an email a very wide picture is sent as a smaller copy. Its size attributes follow it.
      const copy = options.emailPictures ? emailImageSrc(base, width) : null;
      const src = copy ?? base;
      const shown = copy && width && height ? EMAIL_IMAGE_WIDTH : width;
      const shownHeight =
        copy && width && height
          ? Math.max(1, Math.round((height * EMAIL_IMAGE_WIDTH) / width))
          : height;
      const size = shown && shownHeight ? ` width="${shown}" height="${shownHeight}"` : "";
      const srcset = options.responsive ? imageSrcset(src, width) : null;
      const sizes = srcset ? ` srcset="${srcset}" sizes="${IMAGE_SIZES}"` : "";
      return `<figure><img src="${escapeHtml(src)}"${sizes} alt="${escapeHtml(altText(node.attrs.alt))}"${size} loading="lazy" decoding="async"></figure>`;
    }
    default:
      // A block we do not know shows its words and nothing else. It never becomes a tag.
      return children(node, options);
  }
}

/**
 * `responsive` adds a `srcset` to each of our pictures, so a browser can ask for a smaller copy.
 * It is for the reader site only. Feeds and email keep the original address.
 *
 * `origin` (like `https://news.example.com`, no slash at the end) makes every path a full address.
 * Email needs it, because a mail has no site to be relative to.
 */
export interface RenderOptions {
  responsive?: boolean;
  /** An email sends a very wide picture as a smaller copy of the same type (D-139). */
  emailPictures?: boolean;
  origin?: string;
}

/** The post as HTML for the reader site. Only the tags above can come out. Never raw HTML. */
export function renderHtml(doc: unknown, options: RenderOptions = {}): string {
  return readDoc(doc)
    .content.map((node) => renderNode(node, options))
    .join("\n");
}
