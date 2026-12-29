import { describe, expect, it } from "vitest";
import { renderEmail } from "./email";
import { renderHtml } from "./html";
import { renderMarkdown } from "./markdown";
import { renderText } from "./text";

// The editor draws a teal bar beside text that an agent wrote (D-126). It is a mark called `agent`.
// A reader must never see it: no page, email, Markdown or plain text shows anything for it.

const AGENT = { type: "agent" };

function doc(withMark: boolean) {
  const marks = (...more: object[]) => (withMark ? [...more, AGENT] : more);
  return {
    type: "doc",
    content: [
      {
        type: "heading",
        attrs: { level: 2 },
        content: [{ type: "text", text: "A title", marks: marks() }],
      },
      {
        type: "paragraph",
        content: [
          { type: "text", text: "Plain words. ", marks: marks() },
          { type: "text", text: "Bold words", marks: marks({ type: "bold" }) },
          { type: "text", text: " and a ", marks: marks() },
          {
            type: "text",
            text: "link",
            marks: marks({ type: "link", attrs: { href: "/a-post" } }),
          },
        ],
      },
      {
        type: "bulletList",
        content: [
          {
            type: "listItem",
            content: [
              {
                type: "paragraph",
                content: [{ type: "text", text: "A fact. [1]", marks: marks() }],
              },
            ],
          },
        ],
      },
    ],
  };
}

describe("the agent mark", () => {
  it("adds nothing to the web page", () => {
    expect(renderHtml(doc(true), { origin: "https://example.com" })).toBe(
      renderHtml(doc(false), { origin: "https://example.com" }),
    );
    expect(renderHtml(doc(true))).not.toMatch(/agent|data-/i);
  });

  it("adds nothing to the Markdown or the plain text", () => {
    expect(renderMarkdown(doc(true))).toBe(renderMarkdown(doc(false)));
    expect(renderText(doc(true))).toBe(renderText(doc(false)));
  });

  it("adds nothing to the email", () => {
    const input = {
      title: "A letter",
      siteName: "A site",
      origin: "https://example.com",
      postUrl: "https://example.com/a-letter",
    };
    const marked = renderEmail({ ...input, doc: doc(true) });
    const plain = renderEmail({ ...input, doc: doc(false) });
    expect(marked.html).toBe(plain.html);
    expect(marked.text).toBe(plain.text);
  });
});
