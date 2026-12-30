import { describe, expect, it } from "vitest";
import { extractLinks } from "./links";

const link = (text: string, href: unknown, extra: object[] = []) => ({
  type: "text",
  text,
  marks: [{ type: "link", attrs: { href } }, ...extra],
});
const para = (...content: object[]) => ({ type: "paragraph", content });
const doc = (...content: object[]) => ({ type: "doc", content });

describe("extractLinks", () => {
  it("lists each address once, in the order they first appear", () => {
    const result = extractLinks(
      doc(
        para(link("One", "https://example.com/a"), link("Two", "/second")),
        para(link("Again", "https://example.com/a"), link("Three", "https://example.org/")),
      ),
    );
    expect(result).toEqual(["https://example.com/a", "/second", "https://example.org/"]);
  });

  it("finds links inside lists, quotes and headings", () => {
    const result = extractLinks(
      doc(
        { type: "heading", attrs: { level: 2 }, content: [link("Head", "/head")] },
        {
          type: "bulletList",
          content: [
            { type: "listItem", content: [para(link("Item", "https://example.com/item"))] },
          ],
        },
        { type: "blockquote", content: [para(link("Quote", "/quote"))] },
      ),
    );
    expect(result).toEqual(["/head", "https://example.com/item", "/quote"]);
  });

  it("finds a link that has other marks, such as the agent mark", () => {
    expect(
      extractLinks(doc(para(link("Read it", "/post", [{ type: "agent" }, { type: "bold" }])))),
    ).toEqual(["/post"]);
  });

  it("leaves out an address the email would drop", () => {
    const result = extractLinks(
      doc(
        para(
          link("Bad", "javascript:alert(1)"),
          link("Data", "data:text/html,x"),
          link("Space", "https://example.com/a b"),
          link("Empty", ""),
          link("Number", 12),
          link("Missing", undefined),
          link("Good", "https://example.com/ok"),
        ),
      ),
    );
    expect(result).toEqual(["https://example.com/ok"]);
  });

  it("keeps mailto and same-page links, so the check can say they are not checked", () => {
    expect(
      extractLinks(doc(para(link("Mail", "mailto:a@example.com"), link("Top", "#top")))),
    ).toEqual(["mailto:a@example.com", "#top"]);
  });

  it("ignores text without a link, and marks that are not links", () => {
    expect(
      extractLinks(
        doc(
          para(
            { type: "text", text: "Plain" },
            { type: "text", text: "Bold", marks: [{ type: "bold" }] },
          ),
        ),
      ),
    ).toEqual([]);
  });

  it("lists only link marks, even if another mark has an address in it", () => {
    expect(
      extractLinks(
        doc(
          para(
            {
              type: "text",
              text: "Odd",
              marks: [{ type: "bold", attrs: { href: "https://example.com/not-a-link" } }],
            },
            link("Real", "https://example.com/real"),
          ),
        ),
      ),
    ).toEqual(["https://example.com/real"]);
  });

  it("gives nothing for a value that is not a document", () => {
    for (const value of [null, undefined, 5, "text", [], { type: "paragraph" }]) {
      expect(extractLinks(value)).toEqual([]);
    }
  });

  it("does not fail on a very deep or very big post", () => {
    let deep: object = para(link("Deep", "/deep"));
    for (let i = 0; i < 60; i += 1) deep = { type: "blockquote", content: [deep] };
    expect(extractLinks(doc(deep))).toEqual([]);
    const many = Array.from({ length: 700 }, (_, i) => link(`L${i}`, `https://example.com/${i}`));
    expect(extractLinks(doc(para(...many)))).toHaveLength(500);
  });
});
