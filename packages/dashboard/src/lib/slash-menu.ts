export interface Block {
  id: string;
  label: string;
  /** One short line under the label. */
  hint: string;
  /** Other words a writer may type to find it. */
  words: string[];
}

/** What the "/" menu lists, in this order. */
export const BLOCKS: Block[] = [
  { id: "heading", label: "Heading", hint: "Big section title", words: ["h2", "title"] },
  { id: "small-heading", label: "Small heading", hint: "Smaller section title", words: ["h3"] },
  { id: "bullets", label: "Bulleted list", hint: "A simple list of points", words: ["ul"] },
  { id: "numbers", label: "Numbered list", hint: "A list with numbers", words: ["ol"] },
  {
    id: "task-list",
    label: "Task list",
    hint: "A list you can tick off",
    words: ["todo", "checklist", "checkbox"],
  },
  { id: "quote", label: "Quote", hint: "Set words apart", words: ["blockquote"] },
  {
    id: "callout",
    label: "Callout",
    hint: "A note, tip or warning box",
    words: ["note", "tip", "warning", "aside"],
  },
  { id: "table", label: "Table", hint: "Rows and columns", words: ["grid"] },
  { id: "code-block", label: "Code block", hint: "Lines of code, as typed", words: ["pre"] },
  { id: "divider", label: "Divider", hint: "A line between parts", words: ["line", "rule", "hr"] },
  { id: "picture", label: "Picture", hint: "Upload a picture", words: ["image", "photo"] },
];

const LONGEST_QUERY = 20;

/**
 * What a writer has typed after the slash, when the line holds only a slash command. It gives null
 * for any other line, so the menu stays shut while they write a path or a date such as 3/4.
 */
export function slashQuery(lineText: string): string | null {
  const match = new RegExp(`^/([A-Za-z0-9 ]{0,${LONGEST_QUERY}})$`).exec(lineText);
  return match ? (match[1] ?? "") : null;
}

/** The blocks that fit what was typed. It looks at the label and at the other words. */
export function filterBlocks(query: string): Block[] {
  const wanted = query.trim().toLowerCase();
  if (wanted === "") return BLOCKS;
  return BLOCKS.filter(
    (block) =>
      block.label.toLowerCase().includes(wanted) ||
      block.words.some((word) => word.startsWith(wanted)),
  );
}
