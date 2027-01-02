import { describe, expect, it } from "vitest";
import { renderEmail, UNSUBSCRIBE_PLACEHOLDER } from "./email";

const ORIGIN = "https://news.example.test";
const POST_URL = `${ORIGIN}/a-post`;
const doc = {
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: "The first words" }] }],
};
const base = { title: "A post", doc, siteName: "Small Print", origin: ORIGIN, postUrl: POST_URL };

describe("renderEmail with a frame", () => {
  it("gives the frame the cleaned parts and uses the page it returns", () => {
    let seen: Record<string, unknown> | undefined;
    const email = renderEmail({
      ...base,
      postalAddress: "1 Example Road\n\nTown",
      frame: (parts) => {
        seen = { ...parts };
        return `<html><body>${parts.bodyHtml}</body></html>`;
      },
    });
    expect(email.html).toBe("<html><body><p>The first words</p></body></html>");
    expect(seen).toMatchObject({
      title: "A post",
      siteName: "Small Print",
      origin: ORIGIN,
      postUrl: POST_URL,
      addressLines: ["1 Example Road", "Town"],
      unsubscribeUrl: UNSUBSCRIBE_PLACEHOLDER,
    });
    expect(seen?.preview).toBe("The first words");
  });

  it("holds the writer's braces in the body it hands over", () => {
    let body = "";
    renderEmail({
      ...base,
      doc: {
        type: "doc",
        content: [
          { type: "paragraph", content: [{ type: "text", text: "Hi {{{contact.first_name}}}" }] },
        ],
      },
      frame: (parts) => {
        body = parts.bodyHtml;
        return "<html></html>";
      },
    });
    expect(body).toContain("&#123;&#123;&#123;contact.first_name}}}");
  });

  it("still counts clicks: links in the framed page go through the issue address", () => {
    const email = renderEmail({
      ...base,
      trackIssueId: "iss_abc",
      frame: (parts) => `<html><body><a href="${parts.postUrl}">Read</a></body></html>`,
    });
    expect(email.html).toContain(`href="${ORIGIN}/e/c/iss_abc/1"`);
    expect(email.links).toEqual([POST_URL]);
  });

  it("keeps the same plain text with or without a frame", () => {
    const plain = renderEmail(base).text;
    const framed = renderEmail({ ...base, frame: () => "<html></html>" }).text;
    expect(framed).toBe(plain);
  });
});
