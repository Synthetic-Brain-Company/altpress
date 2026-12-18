import { describe, expect, it } from "vitest";
import { renderHtml, renderMarkdown, renderText } from "./index";

const SRC = "/media/med_abcdefghijklmnopqrstuvwx";
const picture = (attrs: Record<string, unknown>) => ({
  type: "doc",
  content: [{ type: "image", attrs }],
});

describe("a picture in a post", () => {
  it("shows as a figure with its words and its size", () => {
    const html = renderHtml(picture({ src: SRC, alt: "A red door", width: 800, height: 600 }));
    expect(html).toBe(
      `<figure><img src="${SRC}" alt="A red door" width="800" height="600" loading="lazy" decoding="async"></figure>`,
    );
  });

  it("leaves the size out when it is not a believable number", () => {
    for (const [width, height] of [
      [0, 10],
      [10, -1],
      ["wide", 10],
      [1.5, 10],
      [99999, 10],
      [null, null],
    ]) {
      const html = renderHtml(picture({ src: SRC, alt: "x", width, height }));
      expect(html).not.toContain("width=");
      expect(html).toContain(`src="${SRC}"`);
    }
  });

  it("drops a picture that is not one of our uploads", () => {
    for (const src of [
      "https://tracker.example/pixel.gif",
      "//tracker.example/pixel.gif",
      "javascript:alert(1)",
      "data:image/svg+xml,<svg onload=alert(1)>",
      "/media/../../etc/passwd",
      "/media/med_short",
      `${SRC}/extra`,
      `${SRC}?x=1`,
      `${SRC}"onerror="alert(1)`,
      " /media/med_abcdefghijklmnopqrstuvwx",
      "/other/med_abcdefghijklmnopqrstuvwx",
      42,
      null,
      undefined,
    ]) {
      expect(renderHtml(picture({ src, alt: "x" })), String(src)).toBe("");
      expect(renderMarkdown(picture({ src, alt: "x" })), String(src)).toBe("");
    }
  });

  it("shows words in the description as words, never as markup", () => {
    const alt = '"><script>alert(1)</script> <img src=x onerror=alert(1)>';
    const html = renderHtml(picture({ src: SRC, alt }));
    expect(html).not.toContain("<script>");
    // Only our own tags have a "<": the figure, the picture and the end of the figure.
    expect(html.match(/</g)).toHaveLength(3);
    expect(html.match(/<img /g)).toHaveLength(1);
    expect(html.match(/"/g)).toHaveLength(8);
    expect(html).toContain("&quot;&gt;&lt;script&gt;");
  });

  it("cuts a very long description and joins its lines", () => {
    const html = renderHtml(
      picture({ src: SRC, alt: `line one\n\n  line two ${"x".repeat(900)}` }),
    );
    const alt = html.match(/alt="([^"]*)"/)?.[1] ?? "";
    expect(alt.startsWith("line one line two ")).toBe(true);
    expect(alt.length).toBe(500);
  });

  it("is a Markdown image with the description kept as words", () => {
    expect(renderMarkdown(picture({ src: SRC, alt: "A [red] door" }))).toBe(
      `![A \\[red\\] door](${SRC})`,
    );
    expect(renderMarkdown(picture({ src: SRC }))).toBe(`![](${SRC})`);
  });

  it("sits between paragraphs and adds no words to the plain text", () => {
    const doc = {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "Before" }] },
        { type: "image", attrs: { src: SRC, alt: "Hidden words" } },
        { type: "paragraph", content: [{ type: "text", text: "After" }] },
      ],
    };
    expect(renderMarkdown(doc)).toBe(`Before\n\n![Hidden words](${SRC})\n\nAfter`);
    expect(renderText(doc)).toBe("Before\nAfter");
    expect(renderHtml(doc)).toContain("<p>Before</p>\n<figure>");
  });
});
