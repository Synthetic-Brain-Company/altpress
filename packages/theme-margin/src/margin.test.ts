import {
  type AccentName,
  contrastRatio,
  type Hex,
  MIN_TEXT_CONTRAST,
  type PostView,
  type SiteView,
} from "@altpress/theme-kit";
import { describe, expect, it } from "vitest";
import { ACCENTS, margin, PALETTE } from "./index";

const FONT_URLS = {
  "source-serif-4.woff2": "/f/serif.woff2",
  "source-serif-4-italic.woff2": "/f/italic.woff2",
  "inter.woff2": "/f/inter.woff2",
};
const css = (accent: AccentName = "indigo") => margin.css({ fontUrls: FONT_URLS, accent });
const site: SiteView = {
  name: "Small Print",
  tagline: "A weekly letter on money.",
  current: "home",
  showSignup: true,
  headings: "serif",
};
const post: PostView = {
  title: "Why rent rises",
  subtitle: "A quiet sum.",
  authorName: "Kavya Menon",
  category: { name: "Cities", href: "/category/cities" },
  dateIso: "2026-12-18T00:00:00.000Z",
  dateText: "18 December 2026",
  tags: [{ name: "rent", href: "/tag/rent" }],
  bodyHtml: "<p>Body <em>text</em>.</p>",
};
const row = {
  href: "/a",
  title: "A title",
  summary: "A line.",
  dateIso: "2026-12-18T00:00:00.000Z",
  dateText: "18 December 2026",
};
const all = (mode: "light" | "dark") => ({
  bg: PALETTE.background[mode] as Hex,
  surface: PALETTE.surface[mode] as Hex,
  text: PALETTE.text[mode] as Hex,
  grey: PALETTE.grey[mode] as Hex,
  line: PALETTE.line[mode] as Hex,
  field: PALETTE.field[mode] as Hex,
});

describe("Margin colours", () => {
  for (const mode of ["light", "dark"] as const) {
    const c = all(mode);
    it(`text, grey text and the avatar text pass 4.5 to 1 in ${mode} mode`, () => {
      expect(contrastRatio(c.text, c.bg)).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
      expect(contrastRatio(c.grey, c.bg)).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
      expect(contrastRatio(c.text, c.surface)).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
      expect(contrastRatio(c.grey, c.surface)).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
      expect(contrastRatio(c.text, c.line)).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
    });
    it(`the border of a field can be seen (3 to 1) in ${mode} mode`, () => {
      expect(contrastRatio(c.field, c.bg)).toBeGreaterThanOrEqual(3);
      expect(contrastRatio(c.field, c.surface)).toBeGreaterThanOrEqual(3);
    });
    for (const name of Object.keys(ACCENTS) as AccentName[]) {
      it(`the ${name} accent works as a link and as a button in ${mode} mode`, () => {
        const accent = ACCENTS[name].colour[mode] as Hex;
        expect(contrastRatio(accent, c.bg), "link on background").toBeGreaterThanOrEqual(
          MIN_TEXT_CONTRAST,
        );
        expect(contrastRatio(accent, c.surface), "link on surface").toBeGreaterThanOrEqual(
          MIN_TEXT_CONTRAST,
        );
        expect(
          contrastRatio(ACCENTS[name].onColour[mode] as Hex, accent),
          "button text on button",
        ).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
      });
    }
  }

  it("keeps the numbers of the design file", () => {
    expect(PALETTE.background).toEqual({ light: "#FFFFFF", dark: "#121214" });
    expect(PALETTE.text).toEqual({ light: "#16161A", dark: "#EDEDEF" });
    expect(PALETTE.grey).toEqual({ light: "#66666E", dark: "#9C9CA4" });
    expect(ACCENTS.indigo.colour).toEqual({ light: "#2B55D9", dark: "#8DA6FF" });
    expect(contrastRatio("#16161A", "#FFFFFF")).toBeCloseTo(18.0, 0);
    expect(contrastRatio("#66666E", "#FFFFFF")).toBeCloseTo(5.7, 1);
    expect(contrastRatio("#8DA6FF", "#121214")).toBeCloseTo(8.0, 0);
  });
});

describe("Margin CSS", () => {
  it("takes light and dark from one file, with the reader's device deciding", () => {
    const text = css();
    expect(text).toContain("color-scheme:light dark");
    expect(text).toContain("light-dark(#FFFFFF,#121214)");
    expect(text).not.toContain("prefers-color-scheme");
  });

  it("moves nothing, so reduced motion has nothing to turn off", () => {
    expect(css()).not.toMatch(/transition|animation|@keyframes|scroll-behavior/);
  });

  it("loads fonts only from the addresses it was given, with a swap, and no other domain", () => {
    const text = css();
    expect(text).toContain("url(/f/serif.woff2)");
    expect(text.match(/font-display:swap/g)).toHaveLength(3);
    expect(text).not.toMatch(/https?:|\/\//);
    expect(text).not.toContain("@import");
  });

  it("shows a thick outline on keyboard focus, in the accent colour", () => {
    expect(css()).toContain(":focus-visible{outline:3px solid var(--accent)");
  });

  it("uses the accent the owner chose", () => {
    expect(css("teal")).toContain("light-dark(#007C77,#4FD1C9)");
    expect(css("indigo")).toContain("light-dark(#2B55D9,#8DA6FF)");
  });

  it("makes the post text a column of about 66 characters at 20 pixels", () => {
    expect(css()).toContain(".body{max-width:32em}");
    expect(css()).toContain("font:400 20px/1.7 var(--serif)");
  });
});

describe("Margin pages", () => {
  const pages = {
    home: margin.home(site, { heading: "Small Print", intro: "x", rows: [row] }),
    post: margin.post(site, post),
    listing: margin.listing(site, { heading: "Cities", intro: "", rows: [row] }),
    search: margin.search(site, { query: "rent", hitCount: 1, rows: [row] }),
    notFound: margin.notFound(site),
    message: margin.message(site, "Check your email", "<p>Sent.</p>"),
  };

  for (const [name, html] of Object.entries(pages)) {
    it(`${name}: no script, no style attribute, no outside address, no storage, one h1, one main`, () => {
      expect(html).not.toMatch(/<script|javascript:|\son[a-z]+=/i);
      expect(html).not.toContain(' style="');
      expect(html).not.toMatch(/(?:src|href|action)="https?:/);
      expect(html).not.toMatch(/localStorage|sessionStorage|document\.cookie|indexedDB/);
      expect(html.match(/<h1[ >]/g)).toHaveLength(1);
      expect(html.match(/<main[ >]/g)).toHaveLength(1);
      expect(html).not.toContain("\u2014");
    });
    it(`${name}: has a header, a footer, a skip link and a menu that folds into details`, () => {
      expect(html).toContain('<a class="skip" href="#main">');
      expect(html).toContain("<header");
      expect(html).toContain("<footer");
      expect(html).toContain("<details");
      expect(html).toContain("<summary>Menu</summary>");
    });
  }

  it("marks the current menu link", () => {
    expect(pages.home).toContain('<a href="/" aria-current="page">Home</a>');
    expect(
      margin.search({ ...site, current: "search" }, { query: "", hitCount: null, rows: [] }),
    ).toContain('<a href="/search" aria-current="page">Search</a>');
  });

  it("escapes every word that came from a writer", () => {
    const evil = `<img src=x onerror=alert(1)>"'&`;
    const bad: SiteView = { ...site, name: evil, tagline: evil };
    const html = [
      margin.home(bad, {
        heading: evil,
        intro: evil,
        rows: [{ ...row, title: evil, summary: evil }],
      }),
      margin.post(bad, {
        ...post,
        title: evil,
        subtitle: evil,
        authorName: evil,
        category: { name: evil, href: `/c?"${evil}` },
        tags: [{ name: evil, href: `/t?"${evil}` }],
      }),
      margin.listing(bad, { heading: evil, intro: evil, rows: [] }),
      margin.search(bad, { query: evil, hitCount: 0, rows: [] }),
      margin.message(bad, evil, "<p>ok</p>"),
    ].join("\n");
    expect(html).not.toContain("<img src=x");
    expect(html).not.toContain("onerror=alert(1)>");
    expect(html).toContain("&#60;img src=x onerror=alert(1)&#62;");
  });

  it("puts the finished post body in as it is", () => {
    expect(pages.post).toContain('<div class="body"><p>Body <em>text</em>.</p></div>');
  });

  it("shows reading time only when it is given", () => {
    expect(pages.post).not.toContain("min read");
    expect(margin.post(site, { ...post, readingMinutes: 8 })).toContain("8 min read");
  });

  it("shows the author as initials in a circle, and nothing when there is no author", () => {
    expect(pages.post).toContain('<span class="dot" aria-hidden="true">KM</span>');
    const none = margin.post(site, { ...post, authorName: undefined });
    expect(none).not.toContain('class="dot"');
    expect(none).not.toContain('class="who"');
  });

  it("draws a picture only when the writer added one", () => {
    expect(pages.post).not.toContain("<img");
    const withCover = margin.post(site, {
      ...post,
      cover: { src: "/media/a", srcset: "/media/a 1x", sizes: "100vw", width: 800, height: 400 },
    });
    expect(withCover).toContain(
      '<img class="cover" src="/media/a" srcset="/media/a 1x" sizes="100vw" width="800" height="400" alt="">',
    );
  });

  it("keeps the sign-up form working the same way, and leaves it out when the owner turned it off", () => {
    expect(pages.home).toContain('<form class="inline" action="/subscribe" method="post">');
    expect(pages.home).toContain('type="email" name="email" required');
    expect(pages.home).toContain('name="website" tabindex="-1" autocomplete="off"');
    expect(pages.home).toContain('href="/#subscribe"');
    const off = margin.home(
      { ...site, showSignup: false },
      { heading: "x", intro: "", rows: [row] },
    );
    expect(off).not.toContain("/subscribe");
    expect(off).not.toContain("Subscribe");
  });

  it("names the sign-up box by its heading only, so the one field called email is the input", () => {
    expect(pages.home).not.toContain("aria-labelledby");
    expect(pages.home.match(/<label/g)).toHaveLength(1);
  });

  it("uses the sans face for titles when the owner chose it", () => {
    expect(pages.home).not.toContain("sans-titles");
    expect(
      margin.home({ ...site, headings: "sans" }, { heading: "x", intro: "", rows: [] }),
    ).toContain('class="page sans-titles"');
  });

  it("marks the words that matched in a search, and says so when nothing matched", () => {
    const hit = margin.search(site, {
      query: "rent",
      hitCount: 1,
      rows: [{ ...row, summaryHtml: "…the <mark>rent</mark> goes up" }],
    });
    expect(hit).toContain("<mark>rent</mark>");
    expect(hit).toContain("1 post found for “rent”.");
    expect(margin.search(site, { query: "zzz", hitCount: 0, rows: [] })).toContain(
      "No posts found for “zzz”.",
    );
    expect(pages.notFound).toContain('<h1 class="title">Page not found</h1>');
    expect(pages.notFound).toContain('action="/search"');
  });

  it("links to older posts when there are some", () => {
    const html = margin.home(site, {
      heading: "x",
      intro: "",
      rows: [row],
      olderHref: "/?cursor=abc",
    });
    expect(html).toContain('<a href="/?cursor=abc">Older posts</a>');
    expect(pages.home).not.toContain("Older posts");
  });
});

describe("Margin weight", () => {
  it("the CSS and a long post (1,200 words) are under 16 KB before they are compressed", () => {
    // The font files are checked in scripts/theme-margin-fonts.test.mjs. With about 69 KB of fonts,
    // this keeps the whole page under the 80 KB budget (D-149).
    const longBody = `<p>${"word ".repeat(1200)}</p>`;
    const biggest = margin.post(site, { ...post, bodyHtml: longBody });
    expect((css() + biggest).length).toBeLessThan(16 * 1024);
  });

  it("names three font files", () => {
    expect([...margin.fontFiles].sort()).toEqual([
      "inter.woff2",
      "source-serif-4-italic.woff2",
      "source-serif-4.woff2",
    ]);
  });
});

describe("the site menu", () => {
  const withMenu: SiteView = {
    ...site,
    menu: [
      { name: "About <us>", href: "/about" },
      { name: "Contact", href: "/contact" },
    ],
  };

  it("puts the chosen pages in the header after Home and Search, escaped, in both menus", () => {
    const html = margin.home(withMenu, { heading: "Small Print", intro: "x", rows: [] });
    const links =
      html.match(/<a href="\/about">About &#60;us&#62;<\/a><a href="\/contact">Contact<\/a>/g) ??
      [];
    expect(links.length).toBe(2);
    expect(html.indexOf('href="/search"')).toBeLessThan(html.indexOf('href="/about"'));
    expect(html).not.toContain("About <us>");
  });

  it("has nothing extra when the menu is empty or left out", () => {
    for (const view of [site, { ...site, menu: [] }]) {
      const html = margin.notFound(view);
      expect(html).toContain('href="/search"');
      expect(html).not.toContain('href="/about"');
    }
  });
});
