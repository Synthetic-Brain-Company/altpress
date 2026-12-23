const BLOCK_START =
  /^<(p|div|h[1-6]|ul|ol|li|blockquote|pre|figure|table|hr|section|article)[\s>/]/i;

/**
 * The body of a WordPress post as HTML. WordPress keeps classic posts as text with blank lines
 * between paragraphs and adds the `<p>` tags only when it shows the page. This does the same:
 * a part with no block tag becomes a paragraph, and a single line break inside it becomes a
 * `<br>`. A `[caption]` keeps what is inside it, a `[gallery]` is dropped, and the comments that
 * the block editor writes are removed. The result is cleaned again by `htmlToDoc`.
 */
export function wordpressHtml(raw: string): string {
  const pre: string[] = [];
  let text = raw
    .replace(/<pre[\s\S]*?<\/pre>/gi, (block) => {
      pre.push(block);
      return `\n\n@@pre${pre.length - 1}@@\n\n`;
    })
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/\[\/?caption[^\]]*\]/gi, "")
    .replace(/\[gallery[^\]]*\]/gi, "")
    .replace(/\r\n?/g, "\n");
  text = text
    .split(/\n[ \t]*\n/)
    .map((part) => part.trim())
    .filter((part) => part !== "")
    .map((part) => (BLOCK_START.test(part) ? part : `<p>${part.replace(/\n/g, "<br>")}</p>`))
    .join("\n");
  return text.replace(
    /(?:<p>)?@@pre(\d+)@@(?:<\/p>)?/g,
    (_, index: string) => pre[Number(index)] ?? "",
  );
}
