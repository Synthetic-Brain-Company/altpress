import { mergeAttributes, Node } from "@tiptap/react";

/**
 * The picture block of a post. It holds the address of an upload (`/media/med_…`), the words that
 * describe it, and its size so the page does not jump while it loads. The server only keeps a
 * picture whose address is one of our own uploads (packages/editor), so a picture pasted from
 * another site is not read here either: only `/media/` addresses are taken from pasted HTML.
 */
export const Picture = Node.create({
  name: "image",
  group: "block",
  atom: true,
  draggable: true,

  addAttributes() {
    return {
      src: { default: null },
      alt: { default: "" },
      width: { default: null },
      height: { default: null },
    };
  },

  parseHTML() {
    return [{ tag: 'img[src^="/media/med_"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ["img", mergeAttributes(HTMLAttributes, { loading: "lazy" })];
  },
});
