import { describe, expect, it } from "vitest";
import { renderEmail, UNSUBSCRIBE_PLACEHOLDER } from "./email";

const base = {
  title: "A post",
  doc: {
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text: "Words." }] }],
  },
  siteName: "The Site",
  origin: "https://news.example.test",
  postUrl: "https://news.example.test/a-post",
};
const ISSUE = "iss_made_up_issue_id_0001";

describe("the email choices link in the footer", () => {
  it("is in every email, in HTML and text, and has no reader in it", () => {
    const { html, text } = renderEmail(base);
    expect(html).toContain('<a href="https://news.example.test/preferences">Email choices</a>');
    expect(text).toContain("Your email choices: https://news.example.test/preferences");
    expect(html.indexOf("/preferences")).toBeLessThan(html.indexOf(UNSUBSCRIBE_PLACEHOLDER));
  });

  it("is not counted as a click, and the other links still are", () => {
    const { html, links } = renderEmail({ ...base, trackIssueId: ISSUE });
    expect(html).toContain('<a href="https://news.example.test/preferences">Email choices</a>');
    expect(links).toEqual(["https://news.example.test/a-post"]);
    expect(html).toContain(`/e/c/${ISSUE}/1`);
    expect(html).not.toContain(`/e/c/${ISSUE}/2`);
  });
});
