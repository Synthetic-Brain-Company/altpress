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

describe("renderEmail with a postal address", () => {
  it("prints the lines in the footer, above the unsubscribe link, in HTML and text", () => {
    const { html, text } = renderEmail({
      ...base,
      postalAddress: "1 Example Road\nTown, 12345\nCountry",
    });
    expect(html).toContain("<p>1 Example Road<br>Town, 12345<br>Country</p>");
    expect(html.indexOf("1 Example Road")).toBeLessThan(html.indexOf(UNSUBSCRIBE_PLACEHOLDER));
    expect(html.indexOf("1 Example Road")).toBeGreaterThan(html.indexOf('class="foot"'));
    expect(text).toContain("1 Example Road\nTown, 12345\nCountry\nUnsubscribe:");
    expect(text.indexOf("Country")).toBeGreaterThan(text.indexOf("Read it on the web"));
  });

  it("changes nothing when there is no address, or only blank lines", () => {
    const plain = renderEmail(base);
    expect(renderEmail({ ...base, postalAddress: "" })).toEqual(plain);
    expect(renderEmail({ ...base, postalAddress: " \n  \n" })).toEqual(plain);
    expect(plain.html).not.toContain("<br>");
  });

  it("writes the address as text: no HTML, and no braces that Resend could fill in", () => {
    const { html, text } = renderEmail({
      ...base,
      postalAddress: "<script>alert(1)</script> & Co\n{{{RESEND_UNSUBSCRIBE_URL}}}",
    });
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt; &amp; Co");
    // Only our own unsubscribe link keeps its braces.
    expect(html.split(UNSUBSCRIBE_PLACEHOLDER)).toHaveLength(2);
    expect(text.split(UNSUBSCRIBE_PLACEHOLDER)).toHaveLength(2);
  });
});
