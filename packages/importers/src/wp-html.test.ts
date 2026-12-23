import { describe, expect, it } from "vitest";
import { wordpressHtml } from "./wp-html";

describe("wordpressHtml", () => {
  it("makes paragraphs from blank lines, and a line break from a single line break", () => {
    expect(wordpressHtml("First line\nsecond line\n\nNext paragraph\r\n\r\n\r\nLast")).toBe(
      "<p>First line<br>second line</p>\n<p>Next paragraph</p>\n<p>Last</p>",
    );
  });

  it("leaves a part that is already a block alone", () => {
    expect(
      wordpressHtml("<h2>Title</h2>\n\ntext with <strong>bold</strong>\n\n<ul>\n<li>a</li>\n</ul>"),
    ).toBe("<h2>Title</h2>\n<p>text with <strong>bold</strong></p>\n<ul>\n<li>a</li>\n</ul>");
  });

  it("removes the comments of the block editor", () => {
    expect(
      wordpressHtml(
        "<!-- wp:paragraph -->\n<p>Hello</p>\n<!-- /wp:paragraph -->\n\n<!-- wp:more --><!--more-->",
      ),
    ).toBe("<p>Hello</p>");
  });

  it("unwraps a caption, and drops a gallery", () => {
    expect(
      wordpressHtml(
        '[caption id="a" align="aligncenter" width="300"]<img src="/a.jpg"> A cat[/caption]\n\n[gallery ids="1,2"]',
      ),
    ).toBe('<p><img src="/a.jpg"> A cat</p>');
  });

  it("keeps a code block as it is, blank lines and all", () => {
    expect(wordpressHtml("Before\n\n<pre>line 1\n\nline 3</pre>\n\nAfter")).toBe(
      "<p>Before</p>\n<pre>line 1\n\nline 3</pre>\n<p>After</p>",
    );
  });

  it("gives an empty text for an empty post", () => {
    expect(wordpressHtml("")).toBe("");
    expect(wordpressHtml("  \n\n  ")).toBe("");
  });
});
