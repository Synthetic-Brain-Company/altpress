import { altText, mediaSrc, type Node, readDoc } from "./doc";

/** More pictures than any real letter has. The rest are left out. */
const MAX_IMAGES = 100;

/** One picture in a post: the address of our upload and the words that describe it. */
export interface DocImage {
  src: string;
  alt: string;
}

/**
 * Every picture of a post, in the order they appear (D-138). It keeps only our own uploads
 * (`mediaSrc`), the same as the web page and the email, so a picture they would drop is not listed.
 * A picture that is used twice is listed twice. The post is not trusted: it may come from an import
 * or an agent.
 */
export function extractImages(doc: unknown): DocImage[] {
  const found: DocImage[] = [];
  const walk = (node: Node): void => {
    if (found.length >= MAX_IMAGES) return;
    if (node.type === "image") {
      const src = mediaSrc(node.attrs.src);
      if (src !== null) found.push({ src, alt: altText(node.attrs.alt) });
    }
    for (const child of node.content) walk(child);
  };
  walk(readDoc(doc));
  return found;
}
