import { describe, expect, it } from "vitest";
import { EMAIL_IMAGE_WIDTH, emailImageSrc, IMAGE_WIDTHS, renderEmail, renderHtml } from "./index";

const ORIGIN = "https://news.example.test";
const MEDIA = "/media/med_abcdefghijklmnopqrstuvwx";
const picture = (attrs: Record<string, unknown>) => ({
  type: "doc",
  content: [{ type: "image", attrs: { src: MEDIA, alt: "A red door", ...attrs } }],
});
const email = (attrs: Record<string, unknown>, extra: Record<string, unknown> = {}) =>
  renderEmail({
    title: "A post",
    siteName: "Example",
    origin: ORIGIN,
    postUrl: `${ORIGIN}/a-post`,
    doc: picture(attrs),
    ...extra,
  }).html;
const COPY = `${ORIGIN}${MEDIA}?w=1200&amp;type=same`;

describe("emailImageSrc", () => {
  it("asks for the 1200 pixel copy of the same type when the picture is wider", () => {
    expect(emailImageSrc(MEDIA, 3000)).toBe(`${MEDIA}?w=1200&type=same`);
    expect(emailImageSrc(MEDIA, 1201)).toBe(`${MEDIA}?w=1200&type=same`);
  });

  it("keeps the original when it is not wider than 1200, or the width is not known", () => {
    expect(emailImageSrc(MEDIA, 1200)).toBeNull();
    expect(emailImageSrc(MEDIA, 800)).toBeNull();
    expect(emailImageSrc(MEDIA, null)).toBeNull();
  });

  it("uses a width that the picture route makes", () => {
    expect([...IMAGE_WIDTHS]).toContain(EMAIL_IMAGE_WIDTH);
  });
});

describe("a picture in an email", () => {
  it("is the smaller copy of the same type when it is very wide, with sizes that follow", () => {
    expect(email({ width: 3000, height: 2000 })).toContain(
      `<img src="${COPY}" alt="A red door" width="1200" height="800" loading="lazy" decoding="async">`,
    );
  });

  it("writes the & of the address as &amp; so the HTML is valid", () => {
    const html = email({ width: 3000, height: 2000 });
    expect(html).not.toContain("?w=1200&type");
    expect(html).toContain("?w=1200&amp;type=same");
  });

  it("keeps the original and its sizes when the picture is 1200 wide or less", () => {
    for (const width of [1200, 800, 400]) {
      const html = email({ width, height: 600 });
      expect(html, String(width)).toContain(
        `<img src="${ORIGIN}${MEDIA}" alt="A red door" width="${width}" height="600"`,
      );
      expect(html).not.toContain("?w=");
    }
  });

  it("keeps the original when the width is not known or not believable", () => {
    for (const width of [undefined, null, 0, "wide", 99999 * 10]) {
      expect(email({ width, height: 600 }), String(width)).not.toContain("?w=");
    }
  });

  it("uses the copy with no size attributes when the height is not known", () => {
    const html = email({ width: 3000 });
    expect(html).toContain(`<img src="${COPY}" alt="A red door" loading="lazy"`);
    expect(html).not.toContain(' width="');
  });

  it("rounds the height of the copy and never makes it 0", () => {
    expect(email({ width: 1500, height: 1001 })).toContain('width="1200" height="801"');
    expect(email({ width: 20000, height: 1 })).toContain('width="1200" height="1"');
  });

  it("is still the copy when the links in the email are tracked", () => {
    const html = email(
      { width: 3000, height: 2000 },
      { trackIssueId: "iss_abcdefghijklmnopqrstuvwx" },
    );
    expect(html).toContain(`<img src="${COPY}"`);
  });

  it("does not change the plain text", () => {
    const text = renderEmail({
      title: "A post",
      siteName: "Example",
      origin: ORIGIN,
      postUrl: `${ORIGIN}/a-post`,
      doc: picture({ width: 3000, height: 2000 }),
    }).text;
    expect(text).not.toContain("?w=");
  });
});

describe("a picture anywhere else", () => {
  it("is not changed by the web page, the feed or any other use of renderHtml", () => {
    const attrs = { width: 3000, height: 2000 };
    const html = renderHtml(picture(attrs), { origin: ORIGIN });
    expect(html).toContain(
      `<img src="${ORIGIN}${MEDIA}" alt="A red door" width="3000" height="2000"`,
    );
    expect(html).not.toContain("type=same");
    expect(renderHtml(picture(attrs), { responsive: true })).not.toContain("type=same");
  });
});
