import { describe, expect, it } from "vitest";
import { renderEmail, UNSUBSCRIBE_PLACEHOLDER } from "./email";

const link = (href: string, text: string) => ({
  type: "text",
  text,
  marks: [{ type: "link", attrs: { href } }],
});

const base = {
  title: "A post",
  doc: {
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [
          link("https://other.example.test/one?a=1&b=2", "First"),
          { type: "text", text: " and " },
          link("https://other.example.test/two", "second"),
          { type: "text", text: " and the first again " },
          link("https://other.example.test/one?a=1&b=2", "again"),
          { type: "text", text: " and " },
          link("mailto:writer@example.test", "mail"),
        ],
      },
    ],
  },
  siteName: "The Site",
  origin: "https://news.example.test",
  postUrl: "https://news.example.test/a-post",
};
const ISSUE = "iss_made_up_issue_id_0001";

describe("renderEmail with link counting", () => {
  it("sends each web link through our own address, one number for each different address", () => {
    const { html, links } = renderEmail({ ...base, trackIssueId: ISSUE });
    // The post address (title and footer) comes first, then the writer's links in order.
    expect(links).toEqual([
      "https://news.example.test/a-post",
      "https://other.example.test/one?a=1&b=2",
      "https://other.example.test/two",
    ]);
    const tracked = `https://news.example.test/e/c/${ISSUE}`;
    expect(html).toContain(`<a href="${tracked}/1">A post</a>`);
    expect(html).toContain(`<a href="${tracked}/2" rel="noopener noreferrer">First</a>`);
    expect(html).toContain(`<a href="${tracked}/3" rel="noopener noreferrer">second</a>`);
    expect(html).toContain(`<a href="${tracked}/2" rel="noopener noreferrer">again</a>`);
    expect(html).toContain(`<a href="${tracked}/1">Read it on the web</a>`);
    expect(html).not.toContain("other.example.test");
  });

  it("keeps the unsubscribe link and a mail link as they are", () => {
    const { html } = renderEmail({ ...base, trackIssueId: ISSUE });
    expect(html).toContain(`<a href="${UNSUBSCRIBE_PLACEHOLDER}">Unsubscribe</a>`);
    expect(html).toContain('href="mailto:writer@example.test"');
  });

  it("has no pixel and no picture of its own, and no reader in any address", () => {
    const { html } = renderEmail({ ...base, trackIssueId: ISSUE });
    expect(html).not.toMatch(/<img/i);
    expect(html).not.toContain("/e/o/");
    for (const match of html.matchAll(/\/e\/c\/[^"]*/g)) {
      expect(match[0]).toMatch(new RegExp(`^/e/c/${ISSUE}/[0-9]+$`));
    }
  });

  it("changes nothing without an issue ID", () => {
    const plain = renderEmail(base);
    expect(plain.links).toEqual([]);
    expect(plain.html).not.toContain("/e/c/");
    expect(plain.html).toContain('href="https://other.example.test/one?a=1&amp;b=2"');
  });

  it("leaves the plain text alone", () => {
    expect(renderEmail({ ...base, trackIssueId: ISSUE }).text).toEqual(renderEmail(base).text);
  });

  it("refuses an issue ID that could break out of the address", () => {
    for (const bad of ["", "a/b", 'x"y', "a b", "x".repeat(65)]) {
      expect(() => renderEmail({ ...base, trackIssueId: bad })).toThrow(TypeError);
    }
  });
});
