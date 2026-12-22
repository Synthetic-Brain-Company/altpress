import { describe, expect, it } from "vitest";
import { renderEmail, renderHtml, UNSUBSCRIBE_PLACEHOLDER } from "./index";

const ORIGIN = "https://news.example.test";
const POST_URL = `${ORIGIN}/a-post`;
const MEDIA = "/media/med_abcdefghijklmnopqrstuvwx";

const text = (value: string, marks: { type: string; attrs?: Record<string, unknown> }[] = []) => ({
  type: "text",
  text: value,
  ...(marks.length ? { marks } : {}),
});
const para = (...content: unknown[]) => ({ type: "paragraph", content });
const doc = (...content: unknown[]) => ({ type: "doc", content });
const link = (value: string, href: string) => text(value, [{ type: "link", attrs: { href } }]);

function email(content: unknown, extra: Record<string, unknown> = {}) {
  return renderEmail({
    title: "A post",
    doc: content,
    siteName: "Small Print",
    origin: ORIGIN,
    postUrl: POST_URL,
    ...extra,
  });
}

describe("renderHtml with an origin", () => {
  it("makes a path link and a picture full addresses", () => {
    const html = renderHtml(
      doc(para(link("About", "/about")), {
        type: "image",
        attrs: { src: MEDIA, alt: "A cat", width: 400, height: 300 },
      }),
      { origin: ORIGIN },
    );
    expect(html).toContain(`href="${ORIGIN}/about"`);
    expect(html).toContain(`src="${ORIGIN}${MEDIA}"`);
  });

  it("keeps full addresses and mail links as they are", () => {
    const html = renderHtml(
      doc(para(link("A", "https://other.example/x"), link("B", "mailto:a@example.test"))),
      { origin: ORIGIN },
    );
    expect(html).toContain('href="https://other.example/x"');
    expect(html).toContain('href="mailto:a@example.test"');
  });

  it("drops a link to a place on the same page and keeps its words", () => {
    const html = renderHtml(doc(para(link("Top", "#top"))), { origin: ORIGIN });
    expect(html).toBe("<p>Top</p>");
  });

  it("changes nothing when there is no origin", () => {
    const html = renderHtml(
      doc(para(link("About", "/about")), { type: "image", attrs: { src: MEDIA } }),
    );
    expect(html).toContain('href="/about"');
    expect(html).toContain(`src="${MEDIA}"`);
    expect(renderHtml(doc(para(link("Top", "#top"))))).toContain('href="#top"');
  });
});

describe("renderEmail", () => {
  it("has the unsubscribe link once, with its braces, in the HTML and the text", () => {
    const { html, text: plain } = email(doc(para(text("Hello"))));
    expect(html.split(UNSUBSCRIBE_PLACEHOLDER)).toHaveLength(2);
    expect(html).toContain(`<a href="${UNSUBSCRIBE_PLACEHOLDER}">Unsubscribe</a>`);
    expect(plain.split(UNSUBSCRIBE_PLACEHOLDER)).toHaveLength(2);
    expect(plain).toContain(`Unsubscribe: ${UNSUBSCRIBE_PLACEHOLDER}`);
  });

  it("holds the title, the words, a link to the post on the web and the site name", () => {
    const { html, text: plain } = email(doc(para(text("The first words"))));
    expect(html).toContain(`<h1><a href="${POST_URL}">A post</a></h1>`);
    expect(html).toContain("<p>The first words</p>");
    expect(html).toContain("signed up for Small Print");
    expect(plain).toContain("A post");
    expect(plain).toContain("The first words");
    expect(plain).toContain(`Read it on the web: ${POST_URL}`);
    expect(plain).toContain("signed up for Small Print");
  });

  it("is a light, complete page with a language and a viewport", () => {
    const { html } = email(doc(para(text("Hello"))));
    expect(html.startsWith("<!doctype html>")).toBe(true);
    expect(html).toContain('<html lang="en">');
    expect(html).toContain('name="color-scheme" content="light"');
    expect(html).toContain('name="viewport"');
  });

  it("uses the preview line you give, or the start of the post", () => {
    const given = email(doc(para(text("Body words"))), { preview: "  Read this one  " }).html;
    expect(given).toContain('opacity:0">Read this one</div>');
    const fallback = email(doc(para(text("Body words")))).html;
    expect(fallback).toContain('opacity:0">Body words</div>');
  });

  it("escapes the title, the site name and the preview", () => {
    const { html, text: plain } = email(doc(para(text("x"))), {
      title: '<script>alert("t")</script>',
      siteName: "<img src=x onerror=alert(1)>",
      preview: "<b>p</b>",
    });
    expect(html).not.toContain("<script");
    expect(html).not.toContain("<img src=x");
    expect(html).not.toContain("<b>p</b>");
    expect(html).toContain("&lt;script&gt;");
    // The plain text is not HTML, so the words stay as they were written.
    expect(plain).toContain('<script>alert("t")</script>');
  });

  it("uses full addresses for links and pictures, and no outside picture", () => {
    const { html } = email(
      doc(
        para(link("About", "/about")),
        { type: "image", attrs: { src: MEDIA, alt: "A cat" } },
        { type: "image", attrs: { src: "https://tracker.example/pixel.gif", alt: "" } },
      ),
    );
    expect(html).toContain(`href="${ORIGIN}/about"`);
    expect(html).toContain(`src="${ORIGIN}${MEDIA}"`);
    expect(html).not.toContain("tracker.example");
    expect(html).not.toMatch(/<img[^>]+src="\/media/);
  });

  it("has no script, frame, form or unsafe link, even from a hostile post", () => {
    const { html } = email(
      doc(
        para(link("Click", "javascript:alert(1)")),
        { type: "script", content: [text("alert(1)")] },
        { type: "iframe", attrs: { src: "https://evil.example" } },
      ),
    );
    expect(html).not.toMatch(/<script|<iframe|<form|javascript:/i);
  });

  it("never lets a writer's braces become a Resend placeholder", () => {
    const hostile = "{{{contact.first_name}}} and {{{RESEND_UNSUBSCRIBE_URL}}}";
    const { html, text: plain } = email(
      doc(para(text(hostile)), para(link("link", "https://example.test/?q={{{contact.email}}}")), {
        type: "codeBlock",
        content: [text("{{{x}}}")],
      }),
      { title: "{{{contact.first_name}}}", siteName: "{{{x}}}", preview: "{{{y}}}" },
    );
    // Only our own unsubscribe links are left with three braces.
    expect(html.match(/\{\{\{/g)).toHaveLength(1);
    expect(plain.match(/\{\{\{/g)).toHaveLength(1);
    expect(html).toContain("&#123;&#123;&#123;contact.first_name}}}");
    expect(plain).toContain("{\u200b{\u200b{contact.first_name}}}");
  });

  it("takes a site address with a port, as on a computer that tests the site", () => {
    const { html } = renderEmail({
      title: "A post",
      doc: doc(para(link("About", "/about"))),
      siteName: "Small Print",
      origin: "http://localhost:8787",
      postUrl: "http://localhost:8787/a-post",
    });
    expect(html).toContain('href="http://localhost:8787/about"');
  });

  it("puts the unsubscribe link in the footer block", () => {
    const { html } = email(doc(para(text("Hello"))));
    expect(html).toMatch(/<div class="foot">[\s\S]*Unsubscribe<\/a>[\s\S]*<\/div>/);
  });

  it("takes a site address with a slash at the end", () => {
    const { html } = renderEmail({
      title: "A post",
      doc: doc(para(link("About", "/about"))),
      siteName: "Small Print",
      origin: `${ORIGIN}/`,
      postUrl: POST_URL,
    });
    expect(html).toContain(`href="${ORIGIN}/about"`);
    expect(html).not.toContain(`${ORIGIN}//`);
  });

  it("refuses a site address that is not a web address, and a post that is somewhere else", () => {
    const base = { title: "t", doc: doc(), siteName: "s" };
    for (const origin of [
      "",
      "news.example.test",
      "javascript:alert(1)",
      `${ORIGIN}/path`,
      "ftp://x.test",
    ]) {
      expect(() => renderEmail({ ...base, origin, postUrl: POST_URL }), origin).toThrow(TypeError);
    }
    for (const postUrl of [
      "https://other.example/a",
      `${ORIGIN}`,
      "/a-post",
      `${ORIGIN}x/a`,
      `${ORIGIN}/a b`,
    ]) {
      expect(() => renderEmail({ ...base, origin: ORIGIN, postUrl }), postUrl).toThrow(TypeError);
    }
  });

  it("still gives a whole email for an empty or broken post", () => {
    for (const content of [doc(), null, "nope", 5]) {
      const { html, text: plain } = email(content);
      expect(html).toContain("Unsubscribe");
      expect(plain).toContain("Unsubscribe:");
    }
  });
});
