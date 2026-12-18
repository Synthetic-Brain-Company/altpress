import { describe, expect, it } from "vitest";
import { textToDoc } from "./text";

describe("textToDoc", () => {
  it("starts a new paragraph at a blank line", () => {
    const doc = textToDoc("One.\n\nTwo.");
    expect(doc.content).toHaveLength(2);
  });

  it("joins the lines inside a paragraph with a space", () => {
    const doc = textToDoc("a\r\n  b  \nc");
    expect(doc.content).toEqual([
      { type: "paragraph", content: [{ type: "text", text: "a b c" }] },
    ]);
  });

  it("keeps markup and Markdown as plain words", () => {
    const doc = textToDoc("<b>x</b> **y**");
    expect(JSON.stringify(doc)).toContain("<b>x</b> **y**");
    expect(doc.content).toHaveLength(1);
  });

  it("gives an empty document for empty text", () => {
    expect(textToDoc("  \n\n ").content).toEqual([]);
  });
});
