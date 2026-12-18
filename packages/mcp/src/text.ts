/**
 * Plain text from an agent becomes a Tiptap document: a blank line starts a new paragraph, and the
 * lines inside a paragraph are joined with a space. The words are stored as text, never as HTML,
 * so markup in them shows as words. Markdown is not parsed.
 */
export function textToDoc(text: string): { type: "doc"; content: unknown[] } {
  const paragraphs = text
    .split(/\r?\n\s*\r?\n/)
    .map((block) =>
      block
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line !== "")
        .join(" "),
    )
    .filter((block) => block !== "");
  return {
    type: "doc",
    content: paragraphs.map((block) => ({
      type: "paragraph",
      content: [{ type: "text", text: block }],
    })),
  };
}
