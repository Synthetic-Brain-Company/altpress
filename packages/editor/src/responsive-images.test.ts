import { describe, expect, it } from "vitest";
import { IMAGE_SIZES, IMAGE_WIDTHS, imageSrcset, renderHtml } from "./index";

const SRC = "/media/med_abcdefghijklmnopqrstuvwx";
const picture = (attrs: Record<string, unknown>) => ({
  type: "doc",
  content: [{ type: "image", attrs }],
});

describe("imageSrcset", () => {
  it("lists each allowed width below the picture, then the original at its own width", () => {
    expect(imageSrcset(SRC, 1000)).toBe(`${SRC}?w=400 400w, ${SRC}?w=800 800w, ${SRC} 1000w`);
    expect(imageSrcset(SRC, 5000)).toBe(
      `${SRC}?w=400 400w, ${SRC}?w=800 800w, ${SRC}?w=1200 1200w, ${SRC}?w=1600 1600w, ${SRC} 5000w`,
    );
  });

  it("never asks for a copy as wide as the picture or wider", () => {
    expect(imageSrcset(SRC, 800)).toBe(`${SRC}?w=400 400w, ${SRC} 800w`);
    expect(imageSrcset(SRC, 401)).toBe(`${SRC}?w=400 400w, ${SRC} 401w`);
  });

  it("gives nothing when no smaller copy would help", () => {
    expect(imageSrcset(SRC, 400)).toBeNull();
    expect(imageSrcset(SRC, 120)).toBeNull();
  });

  it("gives nothing when the width is not known", () => {
    expect(imageSrcset(SRC, null)).toBeNull();
    expect(imageSrcset(SRC, 0)).toBeNull();
  });

  it("uses only the widths the picture route allows", () => {
    const widths = [...(imageSrcset(SRC, 20_000) ?? "").matchAll(/\?w=(\d+)/g)].map((m) =>
      Number(m[1]),
    );
    expect(widths).toEqual([...IMAGE_WIDTHS]);
  });
});

describe("a picture on the reader site", () => {
  const attrs = { src: SRC, alt: "A red door", width: 1000, height: 600 };

  it("has a srcset and sizes when asked for", () => {
    expect(renderHtml(picture(attrs), { responsive: true })).toBe(
      `<figure><img src="${SRC}" srcset="${SRC}?w=400 400w, ${SRC}?w=800 800w, ${SRC} 1000w" sizes="${IMAGE_SIZES}" alt="A red door" width="1000" height="600" loading="lazy" decoding="async"></figure>`,
    );
  });

  it("stays as it was when not asked for (feeds, email, anything else)", () => {
    const html = renderHtml(picture(attrs));
    expect(html).not.toContain("srcset");
    expect(html).toBe(renderHtml(picture(attrs), { responsive: false }));
    expect(html).toContain(`src="${SRC}" alt="A red door"`);
  });

  it("has no srcset when the size is small or not believable", () => {
    for (const width of [200, 400, 0, "wide", null, 99999 * 10]) {
      const html = renderHtml(picture({ ...attrs, width }), { responsive: true });
      expect(html, String(width)).not.toContain("srcset");
    }
  });

  it("still drops a picture that is not one of our uploads", () => {
    const html = renderHtml(picture({ ...attrs, src: "https://tracker.example/p.gif" }), {
      responsive: true,
    });
    expect(html).toBe("");
  });

  it("reaches a picture inside a list or a quote", () => {
    const doc = {
      type: "doc",
      content: [
        {
          type: "blockquote",
          content: [{ type: "image", attrs }],
        },
      ],
    };
    expect(renderHtml(doc, { responsive: true })).toContain("srcset=");
  });
});
