import { describe, expect, it } from "vitest";
import { child, childText, parseXml, XmlReadError, xmlElements } from "./xml";

async function collect(file: Blob, tag = "item") {
  const out: ({ head: string } | { element: string })[] = [];
  for await (const part of xmlElements(file, tag)) out.push(part);
  return out;
}

describe("parseXml", () => {
  it("reads names, attributes, text, CDATA and children", () => {
    const root = parseXml(
      '<?xml version="1.0"?><!-- note --><item a="1" b=\'two &amp; three\'><title>Fish &amp; chips</title><body><![CDATA[<p>raw &amp; kept</p>]]></body><empty/><wp:id>7</wp:id></item>',
    );
    expect(root?.name).toBe("item");
    expect(root?.attrs.get("a")).toBe("1");
    expect(root?.attrs.get("b")).toBe("two & three");
    expect(childText(root as never, "title")).toBe("Fish & chips");
    expect(childText(root as never, "body")).toBe("<p>raw &amp; kept</p>");
    expect(child(root as never, "empty")?.children).toEqual([]);
    expect(childText(root as never, "wp:id")).toBe("7");
    expect(childText(root as never, "missing")).toBe("");
  });

  it("joins text and CDATA in one element, and keeps order of children", () => {
    const root = parseXml("<a>one <![CDATA[two]]> three<b>x</b><b>y</b></a>");
    expect(root?.text).toBe("one two three");
    expect(root?.children.map((item) => item.text)).toEqual(["x", "y"]);
  });

  it("stops at the end of the first element, and gives null for text with no element", () => {
    expect(parseXml("<a>1</a><b>2</b>")?.name).toBe("a");
    expect(parseXml("just words")).toBeNull();
    expect(parseXml("")).toBeNull();
  });

  it("closes the right element when a tag is closed out of order, and ignores a stray closing tag", () => {
    const root = parseXml("</x><a><b>1</a>");
    expect(root?.name).toBe("a");
    expect(root?.children[0]?.text).toBe("1");
  });

  it("closes only the element a closing tag names, and starts the next one outside it", () => {
    const root = parseXml("<a><b>1</a><c>2</c>");
    expect(root?.children.map((item) => item.name)).toEqual(["b"]);
  });

  it("does not load or define anything: a doctype and entities have no effect", () => {
    const root = parseXml(
      '<!DOCTYPE a [<!ENTITY x "boom"><!ENTITY y SYSTEM "file:///etc/passwd">]><a>&x; &y;</a>',
    );
    expect(root?.text).toBe("&x; &y;");
  });

  it("refuses text that is too deep or has too many elements", () => {
    expect(() => parseXml(`${"<a>".repeat(60)}x`)).toThrow(XmlReadError);
    expect(() => parseXml(`<a>${"<b/>".repeat(200_001)}</a>`)).toThrow("too complex");
  });
});

describe("xmlElements", () => {
  const file = (text: string) => new Blob([text]);

  it("gives the head, then each element", async () => {
    const parts = await collect(
      file(
        "<rss><channel><title>T</title>\n<item><a>1</a></item>\n<item>\n<a>2</a></item></channel></rss>",
      ),
    );
    expect(parts).toEqual([
      { head: "<rss><channel><title>T</title>\n" },
      { element: "<item><a>1</a></item>" },
      { element: "<item>\n<a>2</a></item>" },
    ]);
  });

  it("does not take a closing tag inside CDATA as the end", async () => {
    const text = "<c><item><b><![CDATA[a </item> b]]></b></item><item>2</item></c>";
    const parts = await collect(file(text));
    expect(parts.slice(1)).toEqual([
      { element: "<item><b><![CDATA[a </item> b]]></b></item>" },
      { element: "<item>2</item>" },
    ]);
  });

  it("reads the same, whatever size the pieces of the file are", async () => {
    const text = `<c>${"x".repeat(50)}${Array.from({ length: 30 }, (_, i) => `<item><n>${i}</n><![CDATA[${"é".repeat(40)} </item> ]]></item>`).join("\n")}</c>`;
    const whole = await collect(file(text));
    for (const size of [1, 3, 7, 64]) {
      const pieces: Uint8Array[] = [];
      const bytes = new TextEncoder().encode(text);
      for (let at = 0; at < bytes.length; at += size) pieces.push(bytes.slice(at, at + size));
      const parts = await collect(new Blob(pieces.length > 4000 ? [bytes] : pieces));
      expect(parts, `size ${size}`).toEqual(whole);
    }
    expect(whole).toHaveLength(31);
  });

  it("matches the tag name exactly", async () => {
    const parts = await collect(file("<c><items>no</items><item>yes</item></c>"));
    expect(parts.slice(1)).toEqual([{ element: "<item>yes</item>" }]);
  });

  it("gives only a head when there is no element", async () => {
    expect(await collect(file("<rss></rss>"))).toEqual([{ head: "<rss></rss>" }]);
    expect(await collect(file(""))).toEqual([{ head: "" }]);
  });

  it("stops with a plain message when a file has no element and is far too big", async () => {
    await expect(collect(file("a".repeat(21 * 1024 * 1024)))).rejects.toThrow(
      "does not look like an export",
    );
  });

  it("stops with a plain message when one element is far too big", async () => {
    const huge = `<c><item>${"a".repeat(21 * 1024 * 1024)}`;
    await expect(collect(file(huge))).rejects.toThrow("too big");
  });
});
