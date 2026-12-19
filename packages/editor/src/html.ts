import {
  altText,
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

function wrapMark(mark: Mark, inner: string): string {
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
      const href = safeUrl(mark.attrs.href);
      // An unsafe address drops the link. The words stay.
      return href ? `<a href="${escapeHtml(href)}" rel="noopener noreferrer">${inner}</a>` : inner;
    }
    default:
      // A mark we do not know adds no tag.
      return inner;
  }
}

function renderText(node: Node): string {
  let html = escapeHtml(node.text ?? "");
  const marks = [...node.marks].sort(
    (a, b) => MARK_ORDER.indexOf(b.type) - MARK_ORDER.indexOf(a.type),
  );
  // Inner marks are applied first, so the link ends up outside.
  for (const mark of marks) html = wrapMark(mark, html);
  return html;
}

function children(node: Node, options: RenderOptions): string {
  return node.content.map((child) => renderNode(child, options)).join("");
}

function renderNode(node: Node, options: RenderOptions): string {
  switch (node.type) {
    case "text":
      return renderText(node);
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
    case "codeBlock":
      return `<pre><code>${escapeHtml(node.content.map((child) => child.text ?? "").join(""))}</code></pre>`;
    case "hardBreak":
      return "<br>";
    case "horizontalRule":
      return "<hr>";
    case "image": {
      const src = mediaSrc(node.attrs.src);
      // A picture with an address that is not one of our uploads is left out.
      if (!src) return "";
      const width = pixels(node.attrs.width);
      const height = pixels(node.attrs.height);
      const size = width && height ? ` width="${width}" height="${height}"` : "";
      const srcset = options.responsive ? imageSrcset(src, width) : null;
      const sizes = srcset ? ` srcset="${srcset}" sizes="${IMAGE_SIZES}"` : "";
      return `<figure><img src="${src}"${sizes} alt="${escapeHtml(altText(node.attrs.alt))}"${size} loading="lazy" decoding="async"></figure>`;
    }
    default:
      // A block we do not know shows its words and nothing else. It never becomes a tag.
      return children(node, options);
  }
}

/**
 * `responsive` adds a `srcset` to each of our pictures, so a browser can ask for a smaller copy.
 * It is for the reader site only. Feeds and email keep the original address.
 */
export interface RenderOptions {
  responsive?: boolean;
}

/** The post as HTML for the reader site. Only the tags above can come out. Never raw HTML. */
export function renderHtml(doc: unknown, options: RenderOptions = {}): string {
  return readDoc(doc)
    .content.map((node) => renderNode(node, options))
    .join("\n");
}
