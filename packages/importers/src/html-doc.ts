import { safeUrl } from "@altpress/editor";

/**
 * Turns the HTML of an old post into a Tiptap document. The HTML is untrusted: nothing in it is
 * kept except the tags listed here, as plain document nodes. Scripts, styles, frames, forms and
 * their words are dropped. A link keeps its address only if `safeUrl` allows it. A picture keeps
 * its address as it is, and the caller must copy it into AltPress or remove it (`mapDocImages`).
 */

export interface DocMark {
  type: string;
  attrs?: Record<string, unknown>;
}

export interface DocNode {
  type: string;
  attrs?: Record<string, unknown>;
  content?: DocNode[];
  marks?: DocMark[];
  text?: string;
}

/** More than any real post. The rest of the text is left out. */
export const MAX_NODES = 40_000;
const MAX_CONTAINER_DEPTH = 8;
const MAX_SRC_LENGTH = 2000;

const SKIP_TAGS = new Set([
  "script",
  "style",
  "iframe",
  "svg",
  "button",
  "form",
  "noscript",
  "template",
  "head",
  "object",
  "embed",
  "video",
  "audio",
  "canvas",
  "select",
  "textarea",
  "title",
]);
const VOID_TAGS = new Set([
  "br",
  "hr",
  "img",
  "input",
  "meta",
  "link",
  "source",
  "wbr",
  "area",
  "base",
  "col",
  "param",
  "track",
]);
/** Parts of a Substack page that are not the writer's words. */
const SKIP_CLASSES = ["subscription-widget", "paywall-jump", "subscribe-widget"];
const BLOCK_TAGS = new Set([
  "div",
  "section",
  "article",
  "figure",
  "figcaption",
  "header",
  "footer",
  "main",
  "aside",
  "nav",
  "table",
  "thead",
  "tbody",
  "tfoot",
  "tr",
  "td",
  "th",
  "caption",
  "dl",
  "dt",
  "dd",
  "details",
  "summary",
  "address",
  "center",
]);
const MARK_TAGS: Record<string, string> = {
  strong: "bold",
  b: "bold",
  em: "italic",
  i: "italic",
  s: "strike",
  strike: "strike",
  del: "strike",
  u: "underline",
};
const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: "\u00a0",
  hellip: "\u2026",
  mdash: "\u2014",
  ndash: "\u2013",
  lsquo: "\u2018",
  rsquo: "\u2019",
  ldquo: "\u201c",
  rdquo: "\u201d",
  copy: "\u00a9",
  middot: "\u00b7",
  bull: "\u2022",
};

export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (whole, name: string) => {
    if (name.startsWith("#")) {
      const code =
        name[1]?.toLowerCase() === "x" ? Number.parseInt(name.slice(2), 16) : Number(name.slice(1));
      if (
        !Number.isInteger(code) ||
        code < 1 ||
        code > 0x10ffff ||
        (code >= 0xd800 && code < 0xe000)
      ) {
        return "";
      }
      return String.fromCodePoint(code);
    }
    return ENTITIES[name.toLowerCase()] ?? whole;
  });
}

function readAttributes(source: string): Map<string, string> {
  const found = new Map<string, string>();
  const pattern = /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
  for (const match of source.matchAll(pattern)) {
    const name = (match[1] ?? "").toLowerCase();
    if (!found.has(name)) found.set(name, decodeEntities(match[2] ?? match[3] ?? match[4] ?? ""));
  }
  return found;
}

type Frame =
  | { tag: string; kind: "mark"; added: boolean }
  | { tag: string; kind: "container" }
  | { tag: string; kind: "block" }
  | { tag: string; kind: "plain" };

const TOKEN =
  /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][a-zA-Z0-9]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>|([^<]+|<)/g;

const isList = (node: DocNode) => node.type === "bulletList" || node.type === "orderedList";

export function htmlToDoc(html: string): DocNode {
  const doc: DocNode = { type: "doc", content: [] };
  const containers: DocNode[] = [doc];
  const frames: Frame[] = [];
  let marks: DocMark[] = [];
  let inline: DocNode | null = null;
  let count = 0;
  let skipTag: string | null = null;
  let skipDepth = 0;

  const top = () => containers[containers.length - 1] as DocNode;

  /** A list holds only items, so a block put straight into a list goes into its last item. */
  function target(): DocNode {
    const container = top();
    if (!isList(container)) return container;
    const last = container.content?.[container.content.length - 1];
    if (last?.type === "listItem") return last;
    const item: DocNode = { type: "listItem", content: [] };
    container.content?.push(item);
    return item;
  }

  function closeInline() {
    if (inline && inline.type !== "codeBlock") {
      const last = inline.content?.[inline.content.length - 1];
      if (last?.type === "text") {
        last.text = (last.text ?? "").replace(/ +$/, "");
        if (last.text === "") inline.content?.pop();
      }
    }
    inline = null;
  }

  function add(node: DocNode): boolean {
    if (count >= MAX_NODES) return false;
    count += 1;
    target().content?.push(node);
    return true;
  }

  function openTextBlock(node: DocNode) {
    closeInline();
    node.content = [];
    if (add(node)) inline = node;
  }

  function appendText(text: string, active: DocMark[]) {
    if (!inline || text === "" || count >= MAX_NODES) return;
    const content = inline.content as DocNode[];
    const last = content[content.length - 1];
    if (last?.type === "text" && JSON.stringify(last.marks ?? []) === JSON.stringify(active)) {
      last.text = (last.text ?? "") + text;
      return;
    }
    count += 1;
    const node: DocNode = { type: "text", text };
    if (active.length > 0) node.marks = active.map((mark) => ({ ...mark }));
    content.push(node);
  }

  function addText(raw: string) {
    const decoded = decodeEntities(raw);
    if (inline?.type === "codeBlock") {
      appendText(decoded, []);
      return;
    }
    let text = decoded.replace(/[\t\n\r\f ]+/g, " ");
    // The start of a block has no space in front. Spaces between blocks are not text.
    if (!inline?.content?.length) text = text.replace(/^ /, "");
    if (text === "") return;
    if (!inline) openTextBlock({ type: "paragraph" });
    appendText(text, marks);
  }

  function openTag(tag: string, attrs: Map<string, string>, selfClosed: boolean) {
    const classes = attrs.get("class") ?? "";
    const skipped =
      SKIP_TAGS.has(tag) ||
      (!VOID_TAGS.has(tag) && SKIP_CLASSES.some((name) => classes.includes(name)));
    if (skipped) {
      if (!VOID_TAGS.has(tag) && !selfClosed) {
        skipTag = tag;
        skipDepth = 1;
      }
      return;
    }
    if (tag === "br") {
      if (inline?.type === "codeBlock") appendText("\n", []);
      else if (inline && count < MAX_NODES) {
        count += 1;
        inline.content?.push({ type: "hardBreak" });
      }
      return;
    }
    if (tag === "hr") {
      closeInline();
      add({ type: "horizontalRule" });
      return;
    }
    if (tag === "img") {
      const src = (attrs.get("src") || attrs.get("data-src") || "").trim();
      if (src === "" || src.length > MAX_SRC_LENGTH) return;
      closeInline();
      add({ type: "image", attrs: { src, alt: (attrs.get("alt") ?? "").slice(0, 500) } });
      return;
    }
    if (VOID_TAGS.has(tag)) return;

    if (tag === "p") {
      openTextBlock({ type: "paragraph" });
      frames.push({ tag, kind: "block" });
    } else if (/^h[1-6]$/.test(tag)) {
      openTextBlock({ type: "heading", attrs: { level: Number(tag[1]) } });
      frames.push({ tag, kind: "block" });
    } else if (tag === "pre") {
      openTextBlock({ type: "codeBlock" });
      frames.push({ tag, kind: "block" });
    } else if (tag === "blockquote" || tag === "ul" || tag === "ol") {
      closeInline();
      const type =
        tag === "blockquote" ? "blockquote" : tag === "ul" ? "bulletList" : "orderedList";
      const node: DocNode = { type, content: [] };
      if (type === "orderedList") {
        const start = Number(attrs.get("start"));
        if (Number.isInteger(start) && start > 1 && start < 100_000) node.attrs = { start };
      }
      if (containers.length <= MAX_CONTAINER_DEPTH && add(node)) {
        containers.push(node);
        frames.push({ tag, kind: "container" });
      } else {
        frames.push({ tag, kind: "block" });
      }
    } else if (tag === "li") {
      closeInline();
      const list = top();
      if (isList(list) && count < MAX_NODES && containers.length <= MAX_CONTAINER_DEPTH) {
        const item: DocNode = { type: "listItem", content: [] };
        count += 1;
        list.content?.push(item);
        containers.push(item);
        frames.push({ tag, kind: "container" });
      } else {
        frames.push({ tag, kind: "block" });
      }
    } else if (MARK_TAGS[tag]) {
      marks = [...marks, { type: MARK_TAGS[tag] as string }];
      frames.push({ tag, kind: "mark", added: true });
    } else if (tag === "code") {
      // Inside a code block the mark is not written (the text goes in with no marks).
      marks = [...marks, { type: "code" }];
      frames.push({ tag, kind: "mark", added: true });
    } else if (tag === "a") {
      const href = safeUrl(attrs.get("href"));
      if (href) marks = [...marks, { type: "link", attrs: { href } }];
      frames.push({ tag, kind: "mark", added: href !== null });
    } else if (BLOCK_TAGS.has(tag)) {
      closeInline();
      frames.push({ tag, kind: "block" });
    } else {
      // A tag we do not know (a span, a sup). Its words stay. It adds nothing.
      frames.push({ tag, kind: "plain" });
    }
  }

  function pop(frame: Frame) {
    if (frame.kind === "mark") {
      if (frame.added) marks = marks.slice(0, -1);
    } else if (frame.kind === "container") {
      closeInline();
      if (containers.length > 1) containers.pop();
    } else if (frame.kind === "block") {
      closeInline();
    }
  }

  function closeTag(tag: string) {
    const at = frames.map((frame) => frame.tag).lastIndexOf(tag);
    if (at < 0) return;
    while (frames.length > at) pop(frames.pop() as Frame);
  }

  for (const match of html.matchAll(TOKEN)) {
    if (match[4] !== undefined) {
      if (!skipTag) addText(match[4]);
      continue;
    }
    if (match[2] === undefined) continue;
    const closing = match[1] === "/";
    const tag = match[2].toLowerCase();
    if (skipTag) {
      if (tag === skipTag && !VOID_TAGS.has(tag)) {
        skipDepth += closing ? -1 : 1;
        if (skipDepth === 0) skipTag = null;
      }
      continue;
    }
    if (closing) closeTag(tag);
    else openTag(tag, readAttributes(match[3] ?? ""), (match[3] ?? "").trimEnd().endsWith("/"));
  }
  while (frames.length > 0) pop(frames.pop() as Frame);
  closeInline();
  return tidy(doc);
}

const HOLDERS = new Set(["listItem", "bulletList", "orderedList", "blockquote"]);

/** Removes empty blocks, and gives each list item the first paragraph the editor needs. */
function tidy(node: DocNode): DocNode {
  if (!node.content) return node;
  const content: DocNode[] = [];
  for (const child of node.content) {
    const clean = tidy(child);
    const empty = (clean.content?.length ?? 0) === 0;
    if (
      empty &&
      (HOLDERS.has(clean.type) || clean.type === "paragraph" || clean.type === "heading")
    ) {
      continue;
    }
    if (clean.type === "listItem" && clean.content?.[0]?.type !== "paragraph") {
      clean.content = [{ type: "paragraph" }, ...(clean.content ?? [])];
    }
    content.push(clean);
  }
  return { ...node, content };
}

/** The address of every picture in the document, once each, in order. */
export function docImages(doc: DocNode): string[] {
  const found: string[] = [];
  const seen = new Set<string>();
  const walk = (node: DocNode) => {
    if (node.type === "image" && typeof node.attrs?.src === "string" && !seen.has(node.attrs.src)) {
      seen.add(node.attrs.src);
      found.push(node.attrs.src);
    }
    for (const child of node.content ?? []) walk(child);
  };
  walk(doc);
  return found;
}

/**
 * Gives every picture its new attributes (our own address and size), or removes the picture when
 * `replace` gives null. Nothing else changes.
 */
export function mapDocImages(
  doc: DocNode,
  replace: (src: string) => Record<string, unknown> | null,
): DocNode {
  const walk = (node: DocNode): DocNode[] => {
    if (node.type === "image") {
      const attrs = replace(typeof node.attrs?.src === "string" ? node.attrs.src : "");
      return attrs ? [{ ...node, attrs: { ...node.attrs, ...attrs } }] : [];
    }
    if (!node.content) return [node];
    return [{ ...node, content: node.content.flatMap(walk) }];
  };
  return walk(doc)[0] as DocNode;
}
