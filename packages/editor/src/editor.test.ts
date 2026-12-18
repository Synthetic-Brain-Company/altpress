import { describe, expect, it } from "vitest";
import { excerpt, renderHtml, renderMarkdown, renderText, safeUrl } from "./index";

const text = (value: string, marks: { type: string; attrs?: Record<string, unknown> }[] = []) => ({
  type: "text",
  text: value,
  ...(marks.length ? { marks } : {}),
});
const para = (...content: unknown[]) => ({ type: "paragraph", content });
const doc = (...content: unknown[]) => ({ type: "doc", content });

describe("safeUrl", () => {
  it("allows http, https, mailto, a path and a page place", () => {
    for (const url of [
      "https://example.com/a?b=1",
      "http://example.com",
      "HTTPS://EXAMPLE.COM",
      "mailto:a@example.com",
      "/about",
      "#top",
    ]) {
      expect(safeUrl(url), url).toBe(url);
    }
  });

  it("refuses scripts, data, tricks and everything unknown", () => {
    for (const url of [
      "javascript:alert(1)",
      "JaVaScRiPt:alert(1)",
      " javascript:alert(1)",
      "java\tscript:alert(1)",
      "java\nscript:alert(1)",
      "\u0001javascript:alert(1)",
      "data:text/html,<script>1</script>",
      "vbscript:x",
      "//evil.example.com",
      "/\\evil.example.com",
      "https://",
      "https:///x",
      "ftp://example.com",
      "example.com",
      "https://exa mple.com",
      "#",
      "",
      "x".repeat(3000),
    ]) {
      expect(safeUrl(url), JSON.stringify(url)).toBeNull();
    }
    for (const value of [null, undefined, 5, {}, ["https://a.com"]]) {
      expect(safeUrl(value)).toBeNull();
    }
  });
});

describe("renderHtml", () => {
  it("renders the usual blocks and marks", () => {
    const html = renderHtml(
      doc(
        { type: "heading", attrs: { level: 2 }, content: [text("Title")] },
        para(
          text("Hello "),
          text("bold", [{ type: "bold" }]),
          text(" and "),
          text("it", [{ type: "italic" }]),
        ),
        { type: "bulletList", content: [{ type: "listItem", content: [para(text("one"))] }] },
        {
          type: "orderedList",
          attrs: { start: 3 },
          content: [{ type: "listItem", content: [para(text("x"))] }],
        },
        { type: "blockquote", content: [para(text("quote"))] },
        { type: "codeBlock", content: [text("a < b")] },
        { type: "horizontalRule" },
      ),
    );
    expect(html).toContain("<h2>Title</h2>");
    expect(html).toContain("<p>Hello <strong>bold</strong> and <em>it</em></p>");
    expect(html).toContain("<ul><li><p>one</p></li></ul>");
    expect(html).toContain('<ol start="3">');
    expect(html).toContain("<blockquote><p>quote</p></blockquote>");
    expect(html).toContain("<pre><code>a &lt; b</code></pre>");
    expect(html).toContain("<hr>");
  });

  it("shows markup in the text as words, never as tags", () => {
    const html = renderHtml(doc(para(text('<script>alert("x")</script> & <img src=x onerror=1>'))));
    expect(html).not.toMatch(/<script|<img/);
    expect(html).toContain(
      "&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &lt;img src=x onerror=1&gt;",
    );
  });

  it("puts the link outside the other marks and adds rel", () => {
    const html = renderHtml(
      doc(
        para(
          text("go", [{ type: "bold" }, { type: "link", attrs: { href: "https://example.com/" } }]),
        ),
      ),
    );
    expect(html).toBe(
      '<p><a href="https://example.com/" rel="noopener noreferrer"><strong>go</strong></a></p>',
    );
  });

  it("drops an unsafe link and keeps the words", () => {
    for (const href of [
      "javascript:alert(1)",
      "data:text/html,x",
      "//evil.example.com",
      5,
      undefined,
    ]) {
      const html = renderHtml(doc(para(text("click", [{ type: "link", attrs: { href } }]))));
      expect(html, String(href)).toBe("<p>click</p>");
    }
  });

  it("cannot be broken out of through a quote in the address", () => {
    const html = renderHtml(
      doc(
        para(
          text("x", [
            { type: "link", attrs: { href: 'https://a.example/"onmouseover="alert(1)' } },
          ]),
        ),
      ),
    );
    // The quote is written as &quot;, so it cannot end the attribute and start a new one.
    expect(html).toContain("&quot;");
    expect(html).not.toContain('"onmouseover');
    expect(html.match(/ href=/g)).toHaveLength(1);
  });

  it("gives words only for a block it does not know, never a tag", () => {
    const html = renderHtml(
      doc(
        { type: "iframe", attrs: { src: "https://evil.example" }, content: [text("inside")] },
        { type: "script", content: [text("alert(1)")] },
        { type: "paragraph><script", content: [text("odd")] },
        para(text("ok", [{ type: "onclick" }])),
      ),
    );
    expect(html).not.toMatch(/<iframe|<script|onclick/);
    expect(html).toContain("inside");
    expect(html).toContain("<p>ok</p>");
  });

  it("keeps a heading inside h2 to h6", () => {
    const level = (value: unknown) =>
      renderHtml(doc({ type: "heading", attrs: { level: value }, content: [text("H")] }));
    expect(level(1)).toBe("<h2>H</h2>");
    expect(level(99)).toBe("<h6>H</h6>");
    expect(level("x")).toBe("<h2>H</h2>");
    expect(level(undefined)).toBe("<h2>H</h2>");
    expect(level(3)).toBe("<h3>H</h3>");
  });

  it("copes with bad input and very deep nesting", () => {
    for (const value of [
      null,
      undefined,
      5,
      "text",
      [],
      { type: "paragraph" },
      { type: "doc", content: "no" },
    ]) {
      expect(renderHtml(value)).toBe("");
    }
    let deep: unknown = para(text("bottom"));
    for (let i = 0; i < 500; i++) deep = { type: "blockquote", content: [deep] };
    const html = renderHtml(doc(deep));
    expect(html).not.toContain("bottom");
    expect(html.length).toBeLessThan(5000);
  });
});

describe("renderMarkdown", () => {
  it("renders headings, lists, quotes, code and rules", () => {
    const md = renderMarkdown(
      doc(
        { type: "heading", attrs: { level: 2 }, content: [text("Title")] },
        para(text("a "), text("b", [{ type: "bold" }]), text(" "), text("c", [{ type: "italic" }])),
        {
          type: "bulletList",
          content: [
            {
              type: "listItem",
              content: [
                para(text("one")),
                {
                  type: "bulletList",
                  content: [{ type: "listItem", content: [para(text("inner"))] }],
                },
              ],
            },
            { type: "listItem", content: [para(text("two"))] },
          ],
        },
        {
          type: "orderedList",
          attrs: { start: 4 },
          content: [{ type: "listItem", content: [para(text("x"))] }],
        },
        { type: "blockquote", content: [para(text("q1")), para(text("q2"))] },
        { type: "codeBlock", content: [text("let a = `x`;")] },
        { type: "horizontalRule" },
      ),
    );
    expect(md).toContain("## Title");
    expect(md).toContain("a **b** *c*");
    expect(md).toContain("- one\n  - inner\n- two");
    expect(md).toContain("4. x");
    expect(md).toContain("> q1\n>\n> q2");
    expect(md).toContain("```\nlet a = `x`;\n```");
    expect(md).toContain("---");
  });

  it("keeps Markdown characters in the text as words", () => {
    const md = renderMarkdown(doc(para(text("*not bold* and [a](b) <b> `c` _d_"))));
    expect(md).toBe("\\*not bold\\* and \\[a\\](b) \\<b\\> \\`c\\` \\_d\\_");
    expect(renderMarkdown(doc(para(text("# not a heading"))))).toBe("\\# not a heading");
    expect(renderMarkdown(doc(para(text("- not a list"))))).toBe("\\- not a list");
  });

  it("writes safe links, and drops unsafe ones", () => {
    const link = (href: unknown) =>
      renderMarkdown(doc(para(text("t", [{ type: "link", attrs: { href } }]))));
    expect(link("https://example.com/a_(b)")).toBe("[t](https://example.com/a_%28b%29)");
    expect(link("javascript:alert(1)")).toBe("t");
  });

  it("uses a longer fence than any backticks in the code", () => {
    const md = renderMarkdown(doc({ type: "codeBlock", content: [text("```\nx\n```")] }));
    expect(md.startsWith("````\n")).toBe(true);
    expect(md.endsWith("\n````")).toBe(true);
  });

  it("gives words only for an unknown block", () => {
    const md = renderMarkdown(doc({ type: "iframe", content: [para(text("inside"))] }));
    expect(md).toBe("inside");
  });
});

describe("renderText and excerpt", () => {
  const sample = doc(
    { type: "heading", attrs: { level: 2 }, content: [text("Title")] },
    para(text("First "), text("bold", [{ type: "bold" }]), { type: "hardBreak" }, text("line two")),
    { type: "bulletList", content: [{ type: "listItem", content: [para(text("item"))] }] },
  );

  it("gives the words with no marks", () => {
    expect(renderText(sample)).toBe("Title\nFirst bold line two\nitem");
    expect(renderText(doc(para(text("<b>x</b>"))))).toBe("<b>x</b>");
  });

  it("cuts an excerpt at a word and adds an ellipsis", () => {
    const long = doc(para(text("word ".repeat(100))));
    const short = excerpt(long, 50);
    expect(short.length).toBeLessThanOrEqual(50);
    expect(short.endsWith("…")).toBe(true);
    expect(short.endsWith("word…")).toBe(true);
    expect(excerpt(sample, 500)).toBe("Title First bold line two item");
  });
});
