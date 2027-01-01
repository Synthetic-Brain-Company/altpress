import { mergeAttributes, Node } from "@tiptap/react";

/** The tones of a callout. The server and the reader site accept only these (packages/editor). */
export const CALLOUT_TONES = ["note", "tip", "warning"] as const;
export type CalloutTone = (typeof CALLOUT_TONES)[number];

/**
 * A box for a note, a tip or a warning. It holds ordinary blocks (paragraphs, lists). The tone is
 * a word and a colour, never a colour alone: the reader site adds the word to the box itself.
 */
export const Callout = Node.create({
  name: "callout",
  group: "block",
  content: "block+",
  defining: true,

  addAttributes() {
    return {
      tone: {
        default: "note",
        parseHTML: (element) => {
          const tone = element.getAttribute("data-callout");
          return CALLOUT_TONES.find((known) => known === tone) ?? "note";
        },
        renderHTML: (attributes) => ({ "data-callout": attributes.tone }),
      },
    };
  },

  parseHTML() {
    return [{ tag: "aside[data-callout]" }];
  },

  renderHTML({ HTMLAttributes }) {
    return ["aside", mergeAttributes(HTMLAttributes), 0];
  },
});
