import {
  escapeHtml as esc,
  type ListView,
  type PostRowView,
  type PostView,
  type SearchView,
  type SiteView,
  shortDate,
  type Theme,
} from "@altpress/theme-kit";
import { concreteCss } from "./css";

export { PALETTE } from "./colours";

function navLinks(site: SiteView): string {
  const here = (id: SiteView["current"]) => (site.current === id ? ' aria-current="page"' : "");
  const pages = (site.menu ?? []).map(
    (link) => `<a href="${esc(link.href)}">${esc(link.name)}</a>`,
  );
  return `<a href="/"${here("home")}>Home</a><a href="/search"${here("search")}>Search</a>${pages.join("")}`;
}

function header(site: SiteView): string {
  const join = site.showSignup ? '<a class="join" href="/#subscribe">Subscribe</a>' : "";
  const joinInMenu = site.showSignup ? '<a href="/#subscribe">Subscribe</a>' : "";
  return `<header class="site"><div class="wrap"><a class="name" href="/">${esc(site.name)}</a><nav class="wide" aria-label="Main">${navLinks(site)}</nav><div class="tools">${join}</div><details class="narrow"><summary>Menu</summary><nav aria-label="Main">${navLinks(site)}${joinInMenu}</nav></details></div></header>`;
}

function footer(site: SiteView): string {
  const line = site.tagline ? `${esc(site.tagline)} Made with AltPress.` : "Made with AltPress.";
  return `<footer class="site"><div class="wrap"><div><p class="name">${esc(site.name)}</p><p class="small">${line}</p></div><nav aria-label="Footer"><ul><li><a href="/rss.xml">RSS</a></li><li><a href="/search">Search</a></li><li><a href="/preferences">Manage subscription</a></li></ul></nav></div></footer>`;
}

/** The whole body of a page: a link past the menu, the header, the main part and the footer. */
function frame(site: SiteView, mainHtml: string): string {
  return `<div class="page"><a class="skip" href="#main">Skip to the text</a>${header(site)}<main id="main"><div class="wrap">${mainHtml}</div></main>${footer(site)}</div>`;
}

function signupBox(site: SiteView, heading: string): string {
  if (!site.showSignup) return "";
  return `<section class="signup" id="subscribe"><h2>${esc(heading)}</h2><p>New posts by email. Free, and you can leave at any time.</p><form class="inline" action="/subscribe" method="post"><label class="sr" for="signup-email">Your email address</label><input id="signup-email" type="email" name="email" required maxlength="254" autocomplete="email" placeholder="you@example.com"><input class="sr" type="text" name="website" tabindex="-1" autocomplete="off" aria-hidden="true"><button type="submit">Subscribe</button></form><p class="note">We send one link to confirm. No spam.</p></section>`;
}

const two = (n: number) => String(n).padStart(2, "0");

/** The numbered index: number, category label, title, date. */
function index(posts: PostRowView[], first: number): string {
  if (posts.length === 0) return "";
  const items = posts.map((post, at) => {
    const summary = post.summaryHtml ?? esc(post.summary);
    const category = post.category
      ? `<a href="${esc(post.category.href)}">${esc(post.category.name)}</a>`
      : "";
    return `<li><span class="num">${two(first + at)}</span><span class="cat">${category}</span><div><h3><a href="${esc(post.href)}">${esc(post.title)}</a></h3>${summary ? `<p class="sum">${summary}</p>` : ""}</div><time class="when" datetime="${esc(post.dateIso)}">${esc(shortDate(post.dateIso, post.dateText))}</time></li>`;
  });
  return `<ol class="index">${items.join("")}</ol>`;
}

function older(view: ListView): string {
  return view.olderHref
    ? `<p class="more"><a href="${esc(view.olderHref)}">Older posts</a></p>`
    : "";
}

function leadStory(post: PostRowView): string {
  const meta = [
    post.category ? esc(post.category.name) : "",
    esc(shortDate(post.dateIso, post.dateText)),
  ]
    .filter(Boolean)
    .join(" · ");
  const summary = post.summary ? `<p class="sum">${esc(post.summary)}</p>` : "";
  return `<article class="card lead-story"><span class="tag">01</span><h2><a href="${esc(post.href)}">${esc(post.title)}</a></h2>${summary}<p class="meta">${meta}</p><a class="button" href="${esc(post.href)}">Read the post</a></article>`;
}

function home(site: SiteView, view: ListView): string {
  const [lead, ...rest] = view.rows;
  if (!lead) {
    return frame(
      site,
      `<h1 class="title">${esc(view.heading)}</h1><p class="lead">No posts yet. Check back soon.</p>${signupBox(site, `Get ${site.name} by email`)}`,
    );
  }
  const list = rest.length > 0 ? `<h2 class="section">Index</h2>${index(rest, 2)}` : "";
  return frame(
    site,
    `<h1 class="sr">${esc(view.heading)}</h1>${leadStory(lead)}${list}${older(view)}${signupBox(site, `Get ${site.name} by email`)}`,
  );
}

function listing(site: SiteView, view: ListView): string {
  const intro = view.intro ? `<p class="lead">${esc(view.intro)}</p>` : "";
  return frame(
    site,
    `<h1 class="title">${esc(view.heading)}</h1>${intro}${index(view.rows, 1)}${older(view)}`,
  );
}

/** Puts an id on every h2 of the post body, and lists them for the "On this page" column. */
function withHeadingIds(html: string): { html: string; links: { id: string; text: string }[] } {
  const links: { id: string; text: string }[] = [];
  const used = new Set<string>();
  const out = html.replace(/<h2>([\s\S]*?)<\/h2>/g, (_all, inner: string) => {
    const text = inner.replace(/<[^>]*>/g, "").trim();
    if (!text) return `<h2>${inner}</h2>`;
    const base =
      text
        .replace(/&[#a-z0-9]+;/gi, " ")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "") || "section";
    let id = base;
    for (let n = 2; used.has(id); n++) id = `${base}-${n}`;
    used.add(id);
    links.push({ id, text });
    return `<h2 id="${id}">${inner}</h2>`;
  });
  return { html: out, links };
}

function post(site: SiteView, view: PostView): string {
  const body = withHeadingIds(view.bodyHtml);
  const cover = view.cover
    ? `<img class="cover" src="${esc(view.cover.src)}"${view.cover.srcset ? ` srcset="${esc(view.cover.srcset)}"` : ""}${view.cover.sizes ? ` sizes="${esc(view.cover.sizes)}"` : ""} width="${view.cover.width}" height="${view.cover.height}" alt="">`
    : "";
  const subtitle = view.subtitle ? `<p class="lead">${esc(view.subtitle)}</p>` : "";
  const parts = [
    view.authorName ? esc(view.authorName) : "",
    view.category ? `<a href="${esc(view.category.href)}">${esc(view.category.name)}</a>` : "",
    `<time datetime="${esc(view.dateIso)}">${esc(shortDate(view.dateIso, view.dateText))}</time>`,
    view.readingMinutes ? `${view.readingMinutes} min read` : "",
  ].filter(Boolean);
  const toc =
    body.links.length === 0
      ? ""
      : `<h2>On this page</h2><ul>${body.links.map((link) => `<li><a href="#${link.id}">${link.text}</a></li>`).join("")}</ul>`;
  const filed = view.category
    ? `<h2>Filed under</h2><ul><li><a href="${esc(view.category.href)}">${esc(view.category.name)}</a></li></ul>`
    : "";
  const side =
    toc || filed ? `<aside class="side" aria-label="About this post">${toc}${filed}</aside>` : "";
  const tags =
    view.tags.length === 0
      ? ""
      : `<ul class="tags" aria-label="Tags">${view.tags.map((tag) => `<li><a href="${esc(tag.href)}">#${esc(tag.name)}</a></li>`).join("")}</ul>`;
  return frame(
    site,
    `<article><div class="card head"><p class="meta">${parts.join(" / ")}</p><h1>${esc(view.title)}</h1>${subtitle}</div>${cover}<div class="cols">${side}<div><div class="body">${body.html}</div>${tags}</div></div></article>${signupBox(site, `Get ${site.name} by email`)}`,
  );
}

function searchForm(query: string): string {
  return `<form class="inline" action="/search" method="get" role="search"><label class="sr" for="search-box">Search posts</label><input id="search-box" type="search" name="q" value="${esc(query)}" maxlength="100" placeholder="Search posts"><button type="submit">Search</button></form>`;
}

function search(site: SiteView, view: SearchView): string {
  let result = "<p>Type a word or two to search the posts on this site.</p>";
  if (view.hitCount === 0) {
    result = `<p class="found">No posts found for “${esc(view.query)}”. Try fewer or different words.</p>`;
  } else if (view.hitCount !== null) {
    const count = view.hitCount === 1 ? "1 post" : `${view.hitCount} posts`;
    result = `<p class="meta found">${count} found for “${esc(view.query)}”.</p><div class="found">${index(view.rows, 1)}</div>`;
  }
  return frame(
    site,
    `<h1 class="title">Search</h1>${searchForm(view.query)}<div class="results">${result}</div>`,
  );
}

function notFound(site: SiteView): string {
  return frame(
    site,
    `<h1 class="title">Page not found</h1><p class="lead">There is nothing at this address. Try a search, or go back to the start.</p>${searchForm("")}<p class="more"><a href="/">Go to the home page</a></p>`,
  );
}

function message(site: SiteView, title: string, bodyHtml: string): string {
  return frame(
    site,
    `<div class="plain"><h1 class="title">${esc(title)}</h1>${bodyHtml}<p class="more"><a href="/">Back to the home page</a></p></div>`,
  );
}

/** Concrete: heavy type, hard borders, black and yellow. */
export const concrete: Theme = {
  id: "concrete",
  name: "Concrete",
  fontFiles: ["archivo-black.woff2", "archivo.woff2", "jetbrains-mono.woff2"],
  css: concreteCss,
  home,
  post,
  listing,
  search,
  notFound,
  message,
};
