import { Schema } from "@tiptap/pm/model";
import { describe, expect, it } from "vitest";
import { editableContent } from "./editor";

// A new post is saved as {"type":"doc"} and the editor opened it as read-only (found by the
// browser tests). A document with no block is not valid, so the editor starts in one paragraph.

const schema = new Schema({
  nodes: {
    doc: { content: "block+" },
    paragraph: { group: "block", content: "text*" },
    text: { group: "inline" },
  },
});

describe("editableContent", () => {
  it("is a valid document for the editor when a new post has no blocks", () => {
    expect(() => schema.nodeFromJSON({ type: "doc" }).check()).toThrow();
    for (const empty of [{ type: "doc" }, { type: "doc", content: [] }]) {
      const fixed = editableContent(empty);
      expect(() => schema.nodeFromJSON(fixed).check()).not.toThrow();
      expect(fixed).toEqual({ type: "doc", content: [{ type: "paragraph" }] });
    }
  });

  it("leaves a document that has text exactly as it is", () => {
    const doc = {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "Hi" }] }],
    };
    expect(editableContent(doc)).toBe(doc);
  });

  it("leaves a document with a block the editor does not know, so that it stays read-only", () => {
    const doc = { type: "doc", content: [{ type: "fancy-block" }] };
    expect(editableContent(doc)).toBe(doc);
    expect(() => schema.nodeFromJSON(editableContent(doc)).check()).toThrow();
  });

  it("does not touch anything that is not a document", () => {
    const other = { type: "paragraph" };
    expect(editableContent(other)).toBe(other);
  });

  it("does not change the object it was given", () => {
    const empty = { type: "doc" };
    editableContent(empty);
    expect(empty).toEqual({ type: "doc" });
  });
});
