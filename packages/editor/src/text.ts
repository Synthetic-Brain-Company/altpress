import { type Node, readDoc } from "./doc";

const BLOCKS = new Set([
  "paragraph",
  "heading",
  "blockquote",
  "bulletList",
  "orderedList",
  "listItem",
  "codeBlock",
]);

function collect(node: Node, out: string[]): void {
  if (node.type === "text") {
    out.push(node.text ?? "");
    return;
  }
  if (node.type === "hardBreak") out.push(" ");
  for (const child of node.content) collect(child, out);
  if (BLOCKS.has(node.type)) out.push("\n");
}

/** The words of a post with no marks and no tags. For descriptions, search text and plain emails. */
export function renderText(doc: unknown): string {
  const out: string[] = [];
  for (const node of readDoc(doc).content) collect(node, out);
  return out
    .join("")
    .replace(/[ \t]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{2,}/g, "\n")
    .trim();
}

/** A short plain description: the first words, cut at a word edge. */
export function excerpt(doc: unknown, max = 160): string {
  const text = renderText(doc).replace(/\s+/g, " ");
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const edge = cut.lastIndexOf(" ");
  return `${(edge > max / 2 ? cut.slice(0, edge) : cut).trimEnd()}…`;
}
