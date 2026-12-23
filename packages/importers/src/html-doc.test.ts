import { describe, expect, it } from "vitest";
import { decodeEntities, docImages, htmlToDoc, MAX_NODES, mapDocImages } from "./html-doc";

const doc = (html: string) => htmlToDoc(html).content ?? [];
const text = (value: string, marks?: { type: string; attrs?: Record<string, unknown> }[]) =>
  marks ? { type: "text", text: value, marks } : { type: "text", text: value };

describe("htmlToDoc", () => {
  it("makes paragraphs, headings and line breaks", () => {
    expect(doc("<h2>Title</h2><p>One<br>two</p><p>Three</p>")).toEqual([
      { type: "heading", attrs: { level: 2 }, content: [text("Title")] },
      { type: "paragraph", content: [text("One"), { type: "hardBreak" }, text("two")] },
      { type: "paragraph", content: [text("Three")] },
    ]);
  });

  it("keeps bold, italic, strike, underline, code and safe links", () => {
    const [p] = doc(
      '<p><strong>a</strong> <b>b</b><em>c</em><i>d</i><s>e</s><u>f</u><code>g</code> <a href="https://example.org/x">h</a></p>',
    );
    const kinds = (p?.content ?? []).map((node) => [node.text, node.marks?.map((m) => m.type)]);
    expect(kinds).toEqual([
      ["a", ["bold"]],
      [" ", undefined],
      ["b", ["bold"]],
      ["cd", ["italic"]],
      ["e", ["strike"]],
      ["f", ["underline"]],
      ["g", ["code"]],
      [" ", undefined],
      ["h", ["link"]],
    ]);
    expect(p?.content?.at(-1)?.marks?.[0]?.attrs).toEqual({ href: "https://example.org/x" });
  });

  it("joins neighbours with the same marks into one piece of text", () => {
    expect(doc("<p><b>one</b><strong> two</strong></p>")).toEqual([
      { type: "paragraph", content: [text("one two", [{ type: "bold" }])] },
    ]);
  });

  it("drops a link whose address is not safe, and keeps the words", () => {
    for (const href of [
      "javascript:alert(1)",
      "data:text/html,x",
      "  javascript:x",
      "//evil.test",
    ]) {
      expect(doc(`<p><a href="${href}">click</a></p>`)).toEqual([
        { type: "paragraph", content: [text("click")] },
      ]);
    }
    expect(doc("<p><a>no address</a></p>")).toEqual([
      { type: "paragraph", content: [text("no address")] },
    ]);
  });

  it("drops scripts, styles, frames, forms, buttons and the words inside them", () => {
    const html =
      '<p>before</p><script>alert(1)</script><style>p{}</style><iframe src="https://x.test">no</iframe><form><input value="x">form text</form><button>Subscribe</button><svg><text>s</text></svg><p>after</p>';
    expect(doc(html)).toEqual([
      { type: "paragraph", content: [text("before")] },
      { type: "paragraph", content: [text("after")] },
    ]);
  });

  it("drops nested skipped tags as one piece", () => {
    expect(doc("<div>a</div><form><form>x</form>y</form><p>z</p>")).toEqual([
      { type: "paragraph", content: [text("a")] },
      { type: "paragraph", content: [text("z")] },
    ]);
  });

  it("drops the subscribe box and the paywall marker of a Substack page", () => {
    const html =
      '<p>free</p><div class="subscription-widget-wrap"><p>Subscribe now</p><div><p>deep</p></div></div><div class="paywall-jump"></div><p>rest</p>';
    expect(doc(html)).toEqual([
      { type: "paragraph", content: [text("free")] },
      { type: "paragraph", content: [text("rest")] },
    ]);
  });

  it("drops the words inside a paywall marker too", () => {
    expect(doc('<p>a</p><div class="paywall-jump"><p>jump text</p></div><p>b</p>')).toEqual([
      { type: "paragraph", content: [text("a")] },
      { type: "paragraph", content: [text("b")] },
    ]);
  });

  it("keeps the marks around a link that has no safe address", () => {
    expect(doc("<p><b>bold <a>plain</a> still bold</b> after</p>")).toEqual([
      {
        type: "paragraph",
        content: [text("bold plain still bold", [{ type: "bold" }]), text(" after")],
      },
    ]);
  });

  it("reads del as strike-through", () => {
    expect(doc("<p><del>old</del></p>")).toEqual([
      { type: "paragraph", content: [text("old", [{ type: "strike" }])] },
    ]);
  });

  it("keeps a start number only when it is above 1 and below 100000", () => {
    const start = (value: string) => doc(`<ol start="${value}"><li>a</li></ol>`)[0]?.attrs;
    expect(start("5")).toEqual({ start: 5 });
    for (const value of ["0", "1", "-4", "100000", "x", "2.5"]) {
      expect(start(value), value).toBeUndefined();
    }
  });

  it("reads the data-src of a picture that loads late, and cuts a long alt text", () => {
    expect(doc('<img data-src="https://x.test/late.png">')).toEqual([
      { type: "image", attrs: { src: "https://x.test/late.png", alt: "" } },
    ]);
    const [image] = doc(`<img src="https://x.test/a.png" alt="${"w".repeat(600)}">`);
    expect(String(image?.attrs?.alt)).toHaveLength(500);
  });

  it("keeps event handler and style attributes out", () => {
    expect(doc('<p onclick="x()" style="color:red">hi</p>')).toEqual([
      { type: "paragraph", content: [text("hi")] },
    ]);
  });

  it("makes lists, with a start number for an ordered one", () => {
    expect(doc('<ul><li>a</li><li><p>b</p></li></ul><ol start="3"><li>c</li></ol>')).toEqual([
      {
        type: "bulletList",
        content: [
          { type: "listItem", content: [{ type: "paragraph", content: [text("a")] }] },
          { type: "listItem", content: [{ type: "paragraph", content: [text("b")] }] },
        ],
      },
      {
        type: "orderedList",
        attrs: { start: 3 },
        content: [{ type: "listItem", content: [{ type: "paragraph", content: [text("c")] }] }],
      },
    ]);
  });

  it("puts a nested list after the item's first paragraph, and gives a picture-only item a paragraph", () => {
    const [list] = doc(
      '<ul><li>a<ul><li>b</li></ul></li><li><img src="https://x.test/i.png"></li></ul>',
    );
    const [first, second] = list?.content ?? [];
    expect(first?.content?.map((node) => node.type)).toEqual(["paragraph", "bulletList"]);
    expect(second?.content?.map((node) => node.type)).toEqual(["paragraph", "image"]);
  });

  it("makes a quote, a rule and a code block that keeps its line breaks and spaces", () => {
    expect(
      doc("<blockquote><p>q</p></blockquote><hr><pre><code>a  b\n  c<br>d</code></pre>"),
    ).toEqual([
      { type: "blockquote", content: [{ type: "paragraph", content: [text("q")] }] },
      { type: "horizontalRule" },
      { type: "codeBlock", content: [text("a  b\n  c\nd")] },
    ]);
  });

  it("does not put marks on a code block", () => {
    const [block] = doc("<pre><b>x</b><code>y</code></pre>");
    expect(block?.content).toEqual([text("xy")]);
  });

  it("makes a picture a block of its own, with its alt text", () => {
    expect(doc('<p>a<img src="https://x.test/i.png" alt="A cat">b</p>')).toEqual([
      { type: "paragraph", content: [text("a")] },
      { type: "image", attrs: { src: "https://x.test/i.png", alt: "A cat" } },
      { type: "paragraph", content: [text("b")] },
    ]);
    expect(doc('<img alt="no source"><img src="">')).toEqual([]);
    expect(doc(`<img src="https://x.test/${"a".repeat(2100)}">`)).toEqual([]);
  });

  it("reads a Substack picture block and its caption", () => {
    const html =
      '<div class="captioned-image-container"><figure><a class="image-link" href="https://x.test/big.png"><div class="image2-inset"><img src="https://x.test/p.png" alt=""></div></a><figcaption class="image-caption">A caption</figcaption></figure></div>';
    expect(doc(html)).toEqual([
      { type: "image", attrs: { src: "https://x.test/p.png", alt: "" } },
      { type: "paragraph", content: [text("A caption")] },
    ]);
  });

  it("collapses spaces and trims the edges of a block", () => {
    expect(doc("<p>  a \n  b  </p>\n  <p> c </p>")).toEqual([
      { type: "paragraph", content: [text("a b")] },
      { type: "paragraph", content: [text("c")] },
    ]);
  });

  it("puts loose text in a paragraph, and keeps words inside a span", () => {
    expect(doc("loose <span>words <sup>1</sup></span>")).toEqual([
      { type: "paragraph", content: [text("loose words 1")] },
    ]);
  });

  it("drops empty paragraphs, headings and lists", () => {
    expect(doc("<p></p><h2> </h2><ul></ul><ul><li></li></ul><blockquote></blockquote>")).toEqual(
      [],
    );
  });

  it("survives broken HTML, comments and tags that never close", () => {
    expect(doc("<!-- note --><p>a<b>b<p>c</i></b>")).toEqual(
      [
        { type: "paragraph", content: [text("a"), text("b", [{ type: "bold" }])] },
        { type: "paragraph", content: [text("c", [{ type: "bold" }])] },
      ]
        .slice(0, 2)
        .map((node, index) =>
          index === 1 ? { type: "paragraph", content: [text("c", [{ type: "bold" }])] } : node,
        ),
    );
    expect(doc("a < b and 5 > 3")).toEqual([
      { type: "paragraph", content: [text("a < b and 5 > 3")] },
    ]);
    expect(doc("")).toEqual([]);
  });

  it("stops going deeper after a limit, and stops after too many nodes", () => {
    const deep = `${"<blockquote>".repeat(40)}<p>deep</p>${"</blockquote>".repeat(40)}`;
    let depth = 0;
    let node = htmlToDoc(deep).content?.[0];
    while (node?.type === "blockquote") {
      depth += 1;
      node = node.content?.[0];
    }
    expect(depth).toBeLessThanOrEqual(10);
    const many = htmlToDoc("<p>x</p>".repeat(MAX_NODES + 500));
    // A paragraph and its text are two nodes.
    expect(many.content?.length).toBe(MAX_NODES / 2);
    // The cap is on what is added, not only on what is left after cleaning up.
    const pictures = htmlToDoc('<img src="https://x.test/a.png">'.repeat(MAX_NODES + 500));
    expect(pictures.content?.length).toBe(MAX_NODES);
  });

  it("gives only plain document nodes, never HTML text", () => {
    const html = "<p>&lt;script&gt;alert(1)&lt;/script&gt;</p>";
    expect(JSON.stringify(htmlToDoc(html))).toContain("<script>alert(1)</script>");
    expect(doc(html)).toEqual([
      { type: "paragraph", content: [text("<script>alert(1)</script>")] },
    ]);
  });
});

describe("decodeEntities", () => {
  it("decodes the common names and numbers, and leaves unknown ones", () => {
    expect(
      decodeEntities("a&amp;b &lt;c&gt; &quot;d&quot; &#39;e&#39; &#x41; &hellip; &madeup;"),
    ).toBe("a&b <c> \"d\" 'e' A \u2026 &madeup;");
    expect(decodeEntities("&#0; &#1114112; &#xD800;")).toBe("  ");
    expect(decodeEntities("a&#1;b")).toBe("a\u0001b");
    expect(decodeEntities("&amp;lt;")).toBe("&lt;");
  });
});

describe("docImages and mapDocImages", () => {
  const sample = htmlToDoc(
    '<p>a</p><img src="https://x.test/1.png" alt="one"><ul><li><img src="https://x.test/2.png"></li></ul><img src="https://x.test/1.png">',
  );

  it("lists each address once, in order", () => {
    expect(docImages(sample)).toEqual(["https://x.test/1.png", "https://x.test/2.png"]);
  });

  it("swaps in new attributes, keeps the alt text, and removes a picture that has none", () => {
    const mapped = mapDocImages(sample, (src) =>
      src.endsWith("1.png") ? { src: "/media/med_a", width: 10, height: 20 } : null,
    );
    expect(docImages(mapped)).toEqual(["/media/med_a"]);
    const first = mapped.content?.[1];
    expect(first?.attrs).toEqual({ src: "/media/med_a", alt: "one", width: 10, height: 20 });
    // The list item that lost its picture is still a valid item.
    expect(JSON.stringify(mapped)).not.toContain("2.png");
  });

  it("does not change the document it was given", () => {
    const before = JSON.stringify(sample);
    mapDocImages(sample, () => null);
    expect(JSON.stringify(sample)).toBe(before);
  });
});
