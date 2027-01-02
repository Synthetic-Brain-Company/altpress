import {
  contrastRatio,
  type Hex,
  MIN_TEXT_CONTRAST,
  type PostView,
  type SiteView,
} from "@altpress/theme-kit";
import { describe, expect, it } from "vitest";
import { concrete, PALETTE } from "./index";

const FONT_URLS = {
  "archivo-black.woff2": "/f/black.woff2",
  "archivo.woff2": "/f/archivo.woff2",
  "jetbrains-mono.woff2": "/f/mono.woff2",
};
const css = (accent: "indigo" | "teal" = "indigo") => concrete.css({ fontUrls: FONT_URLS, accent });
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
  bodyHtml: "<p>Body <em>text</em>.</p><h2>The habit</h2><p>More.</p><h2>The habit</h2>",
};
const row = (n: number) => ({
  href: `/a${n}`,
  title: `A title ${n}`,
  summary: "A line.",
  dateIso: "2026-12-18T00:00:00.000Z",
  dateText: "18 December 2026",
  category: { name: "Cities", href: "/category/cities" },
});
const c = (mode: "light" | "dark") => ({
  bg: PALETTE.background[mode] as Hex,
  surface: PALETTE.surface[mode] as Hex,
  text: PALETTE.text[mode] as Hex,
  grey: PALETTE.grey[mode] as Hex,
  yellow: PALETTE.yellow[mode] as Hex,
  red: PALETTE.red[mode] as Hex,
  black: PALETTE.black[mode] as Hex,
});

describe("Concrete colours", () => {
  for (const mode of ["light", "dark"] as const) {
    const k = c(mode);
    it(`text, grey text and links pass 4.5 to 1 in ${mode} mode`, () => {
      for (const ground of [k.bg, k.surface]) {
        expect(contrastRatio(k.text, ground)).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
        expect(contrastRatio(k.grey, ground)).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
      }
    });
    it(`yellow is only used behind black text, and black buttons show yellow text (${mode})`, () => {
      expect(contrastRatio(k.black, k.yellow)).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
      expect(contrastRatio(k.yellow, k.black)).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
      expect(contrastRatio("#F5F5F5", k.black)).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
      expect(contrastRatio(k.bg, k.text), "filled menu box").toBeGreaterThanOrEqual(
        MIN_TEXT_CONTRAST,
      );
      expect(contrastRatio("#000000", "#FFFFFF"), "field text").toBeGreaterThanOrEqual(
        MIN_TEXT_CONTRAST,
      );
    });
    it(`the red outline and marks can be seen on the page and on the black band (${mode})`, () => {
      expect(contrastRatio(k.red, k.bg)).toBeGreaterThanOrEqual(3);
      expect(contrastRatio(k.red, k.surface)).toBeGreaterThanOrEqual(3);
    });
  }

  it("keeps the numbers of the design file", () => {
    expect(PALETTE.background).toEqual({ light: "#F2F2F0", dark: "#0E0E0E" });
    expect(PALETTE.text).toEqual({ light: "#000000", dark: "#F5F5F5" });
    expect(PALETTE.yellow).toEqual({ light: "#FFE14D", dark: "#FFE14D" });
    expect(PALETTE.red).toEqual({ light: "#BF261C", dark: "#FF6A5C" });
    expect(contrastRatio("#3D3D3D", "#F2F2F0")).toBeCloseTo(9.7, 1);
  });
});

describe("Concrete CSS", () => {
  it("takes light and dark from one file, with the reader's device deciding", () => {
    const text = css();
    expect(text).toContain("color-scheme:light dark");
    expect(text).toContain("light-dark(#F2F2F0,#0E0E0E)");
    expect(text).not.toContain("prefers-color-scheme");
  });

  it("ignores the owner's accent colour", () => {
    expect(css("teal")).toBe(css("indigo"));
  });

  it("moves a card only on hover, by 4 pixels, with no easing, and not for reduced motion", () => {
    const text = css();
    expect(text).toContain("@media (hover:hover) and (prefers-reduced-motion:no-preference){");
    expect(text).toContain(
      ".card:hover{transform:translate(4px,4px);box-shadow:4px 4px 0 var(--text)}",
    );
    expect(text).not.toMatch(/transition|animation|@keyframes|scroll-behavior/);
    // Every rule that moves something sits inside that one media block.
    const outside = text.replace(/@media \(hover:hover\)[^@]*?\}\}/, "");
    expect(outside).not.toContain("transform");
  });

  it("loads fonts only from the addresses it was given, with a swap, and no other domain", () => {
    const text = css();
    expect(text.match(/font-display:swap/g)).toHaveLength(3);
    expect(text).toContain("url(/f/black.woff2)");
    expect(text).not.toMatch(/https?:|\/\//);
    expect(text).not.toContain("@import");
  });

  it("uses the sizes of the design file", () => {
    const text = css();
    expect(text).toContain("font:400 30px/1.1 var(--head)");
    expect(text).toContain("clamp(34px,6vw,60px)/1.02");
    expect(text).toContain("clamp(40px,8vw,80px)/1.02");
    expect(text).toContain("clamp(36px,7vw,64px)/1.02");
    expect(text).toContain("font:400 19px/1.55 var(--body)");
    expect(text).toContain(".wrap{max-width:1120px");
    expect(text).toContain("box-shadow:8px 8px 0 var(--text)");
    expect(text).toContain("grid-template-columns:220px");
    expect(text).toContain(":focus-visible{outline:4px solid var(--red)");
  });

  it("never sets the post text in the heavy face", () => {
    expect(css()).toContain("--body:Archivo,");
    expect(css()).toMatch(/body\{[^}]*font:400 19px\/1\.55 var\(--body\)/);
  });
});

describe("Concrete pages", () => {
  const pages = {
    home: concrete.home(site, {
      heading: "Small Print",
      intro: "",
      rows: [row(1), row(2), row(3)],
    }),
    homeEmpty: concrete.home(site, { heading: "Small Print", intro: "", rows: [] }),
    post: concrete.post(site, post),
    listing: concrete.listing(site, { heading: "Cities", intro: "", rows: [row(1)] }),
    search: concrete.search(site, { query: "rent", hitCount: 1, rows: [row(1)] }),
    notFound: concrete.notFound(site),
    message: concrete.message(site, "Check your email", "<p>Sent.</p>"),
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
    it(`${name}: has a header, a black footer, a skip link and a menu that folds into details`, () => {
      expect(html).toContain('<a class="skip" href="#main">');
      expect(html).toContain('<header class="site">');
      expect(html).toContain('<footer class="site">');
      expect(html).toContain("<summary>Menu</summary>");
    });
  }

  it("draws the first post as the lead story and the rest as a numbered index from 02", () => {
    expect(pages.home).toContain('<article class="card lead-story"><span class="tag">01</span>');
    expect(pages.home).toContain('<a class="button" href="/a1">Read the post</a>');
    expect(pages.home).toContain('<h2 class="section">Index</h2>');
    expect(pages.home).toContain('<span class="num">02</span>');
    expect(pages.home).toContain('<span class="num">03</span>');
    expect(pages.home).not.toContain('<span class="num">01</span>');
  });

  it("writes dates short, like 18 Dec 2026", () => {
    expect(pages.home).toContain(">18 Dec 2026</time>");
    expect(pages.home).not.toContain("December");
  });

  it("has no index when there is only one post, and a plain empty page when there are none", () => {
    const one = concrete.home(site, { heading: "x", intro: "", rows: [row(1)] });
    expect(one).not.toContain("Index");
    expect(pages.homeEmpty).toContain("No posts yet. Check back soon.");
    expect(pages.homeEmpty).toContain('<h1 class="title">Small Print</h1>');
  });

  it("marks the current menu link", () => {
    expect(pages.home).toContain('<a href="/" aria-current="page">Home</a>');
    const searching = concrete.search(
      { ...site, current: "search" },
      { query: "", hitCount: null, rows: [] },
    );
    expect(searching).toContain('<a href="/search" aria-current="page">Search</a>');
  });

  it("escapes every word that came from a writer", () => {
    const evil = `<img src=x onerror=alert(1)>"'&`;
    const bad: SiteView = { ...site, name: evil, tagline: evil };
    const html = [
      concrete.home(bad, {
        heading: evil,
        intro: evil,
        rows: [
          { ...row(1), title: evil, summary: evil },
          { ...row(2), title: evil },
        ],
      }),
      concrete.post(bad, {
        ...post,
        title: evil,
        subtitle: evil,
        authorName: evil,
        category: { name: evil, href: `/c?"${evil}` },
        tags: [{ name: evil, href: `/t?"${evil}` }],
        bodyHtml: `<h2>${"&lt;b&gt;"}</h2>`,
      }),
      concrete.listing(bad, { heading: evil, intro: evil, rows: [] }),
      concrete.search(bad, { query: evil, hitCount: 0, rows: [] }),
      concrete.message(bad, evil, "<p>ok</p>"),
    ].join("\n");
    expect(html).not.toContain("<img src=x");
    expect(html).not.toContain("onerror=alert(1)>");
    expect(html).toContain("&#60;img src=x onerror=alert(1)&#62;");
  });

  it("gives every h2 of the post an id, and lists them under On this page", () => {
    expect(pages.post).toContain('<h2 id="the-habit">The habit</h2>');
    expect(pages.post).toContain('<h2 id="the-habit-2">The habit</h2>');
    expect(pages.post).toContain("<h2>On this page</h2>");
    expect(pages.post).toContain('<a href="#the-habit">The habit</a>');
    expect(pages.post).toContain('<a href="#the-habit-2">The habit</a>');
    expect(pages.post).toContain("<h2>Filed under</h2>");
  });

  it("leaves the side column out when the post has no headings and no category", () => {
    const bare = concrete.post(site, { ...post, category: undefined, bodyHtml: "<p>Short.</p>" });
    expect(bare).not.toContain('class="side"');
    expect(bare).toContain('<div class="body"><p>Short.</p></div>');
  });

  it("puts the finished post body in as it is, and the author, category and date in one line", () => {
    expect(pages.post).toContain(
      '<p class="meta">Kavya Menon / <a href="/category/cities">Cities</a> / <time datetime="2026-12-18T00:00:00.000Z">18 Dec 2026</time></p>',
    );
    expect(pages.post).toContain("<p>Body <em>text</em>.</p>");
  });

  it("shows reading time only when it is given", () => {
    expect(pages.post).not.toContain("min read");
    expect(concrete.post(site, { ...post, readingMinutes: 8 })).toContain("8 min read");
  });

  it("writes tags as monospace words with a # sign", () => {
    expect(pages.post).toContain('<a href="/tag/rent">#rent</a>');
  });

  it("draws a picture only when the writer added one", () => {
    expect(pages.post).not.toContain("<img");
    const withCover = concrete.post(site, {
      ...post,
      cover: { src: "/media/a", srcset: "/media/a 1x", sizes: "100vw", width: 800, height: 400 },
    });
    expect(withCover).toContain(
      '<img class="cover" src="/media/a" srcset="/media/a 1x" sizes="100vw" width="800" height="400" alt="">',
    );
  });

  it("keeps the sign-up form working the same way as Margin, and leaves it out when turned off", () => {
    expect(pages.home).toContain('<form class="inline" action="/subscribe" method="post">');
    expect(pages.home).toContain('type="email" name="email" required');
    expect(pages.home).toContain('name="website" tabindex="-1" autocomplete="off"');
    expect(pages.home).toContain('href="/#subscribe"');
    expect(pages.home.match(/<label/g)).toHaveLength(1);
    expect(pages.home).not.toContain("aria-labelledby");
    const off = concrete.home(
      { ...site, showSignup: false },
      { heading: "x", intro: "", rows: [row(1)] },
    );
    expect(off).not.toContain("/subscribe");
    expect(off).not.toContain("Subscribe");
  });

  it("ignores the headings choice, because Concrete has its own fonts", () => {
    const sans = concrete.home(
      { ...site, headings: "sans" },
      { heading: "x", intro: "", rows: [row(1)] },
    );
    expect(sans).toBe(concrete.home(site, { heading: "x", intro: "", rows: [row(1)] }));
  });

  it("marks the words that matched in a search, and says so when nothing matched", () => {
    const hit = concrete.search(site, {
      query: "rent",
      hitCount: 1,
      rows: [{ ...row(1), summaryHtml: "…the <mark>rent</mark> goes up" }],
    });
    expect(hit).toContain("<mark>rent</mark>");
    expect(hit).toContain("1 post found for “rent”.");
    expect(concrete.search(site, { query: "zzz", hitCount: 0, rows: [] })).toContain(
      "No posts found for “zzz”.",
    );
    expect(pages.notFound).toContain('<h1 class="title">Page not found</h1>');
    expect(pages.notFound).toContain('action="/search"');
  });

  it("links to older posts when there are some", () => {
    const html = concrete.home(site, {
      heading: "x",
      intro: "",
      rows: [row(1), row(2)],
      olderHref: "/?cursor=abc",
    });
    expect(html).toContain('<a href="/?cursor=abc">Older posts</a>');
    expect(pages.home).not.toContain("Older posts");
  });
});

describe("Concrete weight", () => {
  it("the CSS and a long post (1,200 words) are under 22 KB before they are compressed", () => {
    // The fonts are checked in scripts/theme-concrete-fonts.test.mjs. With about 54 KB of fonts,
    // this keeps the whole page under the 80 KB budget (D-150).
    const longBody = `<p>${"word ".repeat(1200)}</p>`;
    const biggest = concrete.post(site, { ...post, bodyHtml: longBody });
    expect((css() + biggest).length).toBeLessThan(22 * 1024);
  });

  it("names three font files", () => {
    expect([...concrete.fontFiles].sort()).toEqual([
      "archivo-black.woff2",
      "archivo.woff2",
      "jetbrains-mono.woff2",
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
    const html = concrete.home(withMenu, { heading: "Small Print", intro: "x", rows: [] });
    const links =
      html.match(/<a href="\/about">About &#60;us&#62;<\/a><a href="\/contact">Contact<\/a>/g) ??
      [];
    expect(links.length).toBe(2);
    expect(html.indexOf('href="/search"')).toBeLessThan(html.indexOf('href="/about"'));
    expect(html).not.toContain("About <us>");
  });

  it("has nothing extra when the menu is empty or left out", () => {
    for (const view of [site, { ...site, menu: [] }]) {
      const html = concrete.notFound(view);
      expect(html).toContain('href="/search"');
      expect(html).not.toContain('href="/about"');
    }
  });
});
