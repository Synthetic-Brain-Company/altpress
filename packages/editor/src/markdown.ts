import { altText, mediaSrc, type Node, readDoc, safeUrl } from "./doc";
import { calloutTone } from "./html";

/** Characters that would turn plain words into Markdown. A backslash in front keeps them as words. */
export function escapeMarkdown(text: string): string {
  return text.replace(/[\\`*_[\]<>~|]/g, "\\$&").replace(/^(\s*)([#+-]|\d+[.)])(?=\s)/gm, "$1\\$2");
}

function inline(node: Node): string {
  if (node.type === "hardBreak") return "  \n";
  if (node.type !== "text") return node.content.map(inline).join("");
  const text = node.text ?? "";
  const has = (type: string) => node.marks.some((mark) => mark.type === type);
  let out: string;
  if (has("code")) {
    // The fence must be longer than any run of backticks inside the code.
    const longest = Math.max(0, ...(text.match(/`+/g) ?? []).map((run) => run.length));
    const fence = "`".repeat(longest + 1);
    out = `${fence}${text.startsWith("`") || text.endsWith("`") ? ` ${text} ` : text}${fence}`;
  } else {
    out = escapeMarkdown(text);
  }
  if (has("bold")) out = `**${out}**`;
  if (has("italic")) out = `*${out}*`;
  if (has("strike")) out = `~~${out}~~`;
  const link = node.marks.find((mark) => mark.type === "link");
  const href = link ? safeUrl(link.attrs.href) : null;
  if (href) {
    // Brackets and spaces would end the address early, so they are written as %-codes.
    const safe = href.replace(/[()]/g, (char) => (char === "(" ? "%28" : "%29"));
    out = `[${out}](${safe})`;
  }
  return out;
}

function indent(text: string, prefix: string, firstPrefix = prefix): string {
  // A blank line keeps the prefix without its trailing space, so a quote stays one quote.
  return text
    .split("\n")
    .map((line, index) =>
      line === "" ? prefix.trimEnd() : (index === 0 ? firstPrefix : prefix) + line,
    )
    .join("\n");
}

const LISTS = new Set(["bulletList", "orderedList"]);

/** The blocks inside one list item. A list inside it follows on the next line, with no blank line. */
function itemBlocks(nodes: Node[]): string {
  let out = "";
  for (const node of nodes) {
    const text = block(node);
    if (text === "") continue;
    out += out === "" ? text : `${LISTS.has(node.type) ? "\n" : "\n\n"}${text}`;
  }
  return out;
}

function blocks(nodes: Node[]): string {
  return nodes
    .map(block)
    .filter((text) => text !== "")
    .join("\n\n");
}

/** One table cell on one line. A line break or a bar would break the row, so they become a space or `\|`. */
function cellText(cell: Node): string {
  return cell.content
    .map((child) => child.content.map(inline).join(""))
    .join(" ")
    .replace(/\s*\n\s*/g, " ")
    .trim();
}

/** A pipe table. Markdown needs a header line, so the first row is the header. */
function table(node: Node): string {
  const rows = node.content.map((row) => row.content.map(cellText));
  const width = Math.max(0, ...rows.map((row) => row.length));
  if (rows.length === 0 || width === 0) return "";
  const line = (cells: string[]) =>
    `| ${Array.from({ length: width }, (_, index) => cells[index] ?? "").join(" | ")} |`;
  const [head = [], ...body] = rows;
  return [line(head), line(Array(width).fill("---")), ...body.map(line)].join("\n");
}

function block(node: Node): string {
  switch (node.type) {
    case "paragraph":
      return node.content.map(inline).join("");
    case "heading": {
      const raw = Number(node.attrs.level);
      const level = Number.isInteger(raw) ? Math.min(Math.max(raw, 2), 6) : 2;
      return `${"#".repeat(level)} ${node.content.map(inline).join("")}`;
    }
    case "blockquote":
      return indent(blocks(node.content), "> ");
    case "bulletList":
      return node.content.map((item) => indent(itemBlocks(item.content), "  ", "- ")).join("\n");
    case "orderedList": {
      const start = Number(node.attrs.start);
      const first = Number.isInteger(start) && start > 0 && start < 100000 ? start : 1;
      return node.content
        .map((item, index) => {
          const label = `${first + index}. `;
          return indent(itemBlocks(item.content), " ".repeat(label.length), label);
        })
        .join("\n");
    }
    case "taskList":
      return node.content
        .map((item) =>
          indent(itemBlocks(item.content), "  ", item.attrs.checked === true ? "- [x] " : "- [ ] "),
        )
        .join("\n");
    case "table":
      return table(node);
    case "callout": {
      const tone = calloutTone(node.attrs.tone);
      const label = `${tone.charAt(0).toUpperCase()}${tone.slice(1)}`;
      return indent(`**${label}**\n\n${blocks(node.content)}`, "> ");
    }
    case "codeBlock": {
      const code = node.content.map((child) => child.text ?? "").join("");
      const longest = Math.max(2, ...(code.match(/`+/g) ?? []).map((run) => run.length));
      const fence = "`".repeat(longest + 1);
      return `${fence}\n${code}\n${fence}`;
    }
    case "horizontalRule":
      return "---";
    case "image": {
      const src = mediaSrc(node.attrs.src);
      return src ? `![${escapeMarkdown(altText(node.attrs.alt))}](${src})` : "";
    }
    case "text":
    case "hardBreak":
      return inline(node);
    case "listItem":
      return blocks(node.content);
    default:
      // A block we do not know gives its words, never its markup.
      return node.content.length > 0 ? blocks(node.content) : "";
  }
}

/** The post as Markdown, for `/{slug}.md`, llms.txt readers and the export. */
export function renderMarkdown(doc: unknown): string {
  return blocks(readDoc(doc).content);
}
