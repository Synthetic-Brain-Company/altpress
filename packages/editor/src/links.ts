import { type Node, readDoc, safeUrl } from "./doc";

/** More links than any real post has. The rest are left out. */
const MAX_LINKS = 500;

/**
 * Every web address a post links to, once each, in the order they first appear (D-137). It reads
 * the link marks of the text, and it keeps only addresses that `safeUrl` allows, so an unsafe
 * address that the email would drop is not listed. The post is not trusted: it may come from an
 * import or an agent.
 */
export function extractLinks(doc: unknown): string[] {
  const found: string[] = [];
  const seen = new Set<string>();
  const walk = (node: Node): void => {
    if (found.length >= MAX_LINKS) return;
    for (const mark of node.marks) {
      if (mark.type !== "link") continue;
      const href = safeUrl(mark.attrs.href);
      if (href !== null && !seen.has(href)) {
        seen.add(href);
        found.push(href);
      }
    }
    for (const child of node.content) walk(child);
  };
  walk(readDoc(doc));
  return found;
}
