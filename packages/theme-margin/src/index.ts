import {
  escapeHtml as esc,
  type ListView,
  type PostRowView,
  type PostView,
  type SearchView,
  type SiteView,
  type Theme,
} from "@altpress/theme-kit";
import { marginCss } from "./css";

export { ACCENTS, PALETTE } from "./colours";

function initials(name: string): string {
  const letters = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => Array.from(word)[0] ?? "");
  return letters.join("").toUpperCase();
}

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
  return `<header class="site"><a class="name" href="/">${esc(site.name)}</a><nav class="wide" aria-label="Main">${navLinks(site)}</nav>${join}<details class="narrow"><summary>Menu</summary><nav aria-label="Main">${navLinks(site)}${joinInMenu}</nav></details></header>`;
}

function footer(site: SiteView): string {
  const line = site.tagline ? `${esc(site.tagline)} Made with AltPress.` : "Made with AltPress.";
  return `<footer class="site"><p class="name">${esc(site.name)}</p><p class="small">${line}</p><nav aria-label="Footer"><ul><li><a href="/rss.xml">RSS</a></li><li><a href="/search">Search</a></li><li><a href="/preferences">Manage subscription</a></li></ul></nav></footer>`;
}

/** The whole body of a page: a link past the menu, the header, the main part and the footer. */
function frame(site: SiteView, mainHtml: string): string {
  const sans = site.headings === "sans" ? " sans-titles" : "";
  return `<div class="page${sans}"><a class="skip" href="#main">Skip to the text</a><div class="wrap">${header(site)}<main id="main">${mainHtml}</main></div><div class="wrap">${footer(site)}</div></div>`;
}

function signupBox(site: SiteView, heading: string): string {
  if (!site.showSignup) return "";
  return `<section class="signup" id="subscribe"><h2>${esc(heading)}</h2><p>New posts by email. Free, and you can leave at any time.</p><form class="inline" action="/subscribe" method="post"><label class="sr" for="signup-email">Your email address</label><input id="signup-email" type="email" name="email" required maxlength="254" autocomplete="email" placeholder="you@example.com"><input class="sr" type="text" name="website" tabindex="-1" autocomplete="off" aria-hidden="true"><button type="submit">Subscribe</button></form><p class="note">We send one link to confirm. No spam.</p></section>`;
}

function row(post: PostRowView, layout: "dated" | "stacked"): string {
  const time = `<time datetime="${esc(post.dateIso)}">${esc(post.dateText)}</time>`;
  const summary = post.summaryHtml ?? esc(post.summary);
  const sum = summary ? `<p class="sum">${summary}</p>` : "";
  if (layout === "dated") {
    return `<li><div class="row"><div class="when">${time}</div><div><h2><a href="${esc(post.href)}">${esc(post.title)}</a></h2>${sum}</div></div></li>`;
  }
  const category = post.category
    ? `<a href="${esc(post.category.href)}">${esc(post.category.name)}</a> · `
    : "";
  return `<li><div class="row stacked"><h2><a href="${esc(post.href)}">${esc(post.title)}</a></h2>${sum}<p class="meta">${category}${time}</p></div></li>`;
}

function rows(posts: PostRowView[], layout: "dated" | "stacked"): string {
  return posts.length === 0
    ? ""
    : `<ul class="rows">${posts.map((post) => row(post, layout)).join("")}</ul>`;
}

function older(view: ListView): string {
  return view.olderHref
    ? `<p class="more"><a href="${esc(view.olderHref)}">Older posts</a></p>`
    : "";
}

function home(site: SiteView, view: ListView): string {
  const intro = view.intro ? `<p class="lead">${esc(view.intro)}</p>` : "";
  const list =
    view.rows.length === 0
      ? "<p>No posts yet. Check back soon.</p>"
      : `<p class="label">Writing</p>${rows(view.rows, "dated")}`;
  return frame(
    site,
    `<h1 class="title">${esc(view.heading)}</h1>${intro}${signupBox(site, "Subscribe by email")}${list}${older(view)}`,
  );
}

function listing(site: SiteView, view: ListView): string {
  const intro = view.intro ? `<p class="lead">${esc(view.intro)}</p>` : "";
  return frame(
    site,
    `<h1 class="title">${esc(view.heading)}</h1>${intro}${rows(view.rows, "stacked")}${older(view)}`,
  );
}

function post(site: SiteView, view: PostView): string {
  const cover = view.cover
    ? `<img class="cover" src="${esc(view.cover.src)}"${view.cover.srcset ? ` srcset="${esc(view.cover.srcset)}"` : ""}${view.cover.sizes ? ` sizes="${esc(view.cover.sizes)}"` : ""} width="${view.cover.width}" height="${view.cover.height}" alt="">`
    : "";
  const subtitle = view.subtitle ? `<p class="lead">${esc(view.subtitle)}</p>` : "";
  const parts = [
    view.category ? `<a href="${esc(view.category.href)}">${esc(view.category.name)}</a>` : "",
    `<time datetime="${esc(view.dateIso)}">${esc(view.dateText)}</time>`,
    view.readingMinutes ? `${view.readingMinutes} min read` : "",
  ].filter(Boolean);
  const dot = view.authorName
    ? `<span class="dot" aria-hidden="true">${esc(initials(view.authorName))}</span>`
    : "";
  const who = view.authorName ? `<p class="who">${esc(view.authorName)}</p>` : "";
  const byline = `<div class="byline">${dot}<div>${who}<p class="meta">${parts.join(" · ")}</p></div></div>`;
  const tags =
    view.tags.length === 0
      ? ""
      : `<ul class="tags" aria-label="Tags">${view.tags.map((tag) => `<li><a href="${esc(tag.href)}">${esc(tag.name)}</a></li>`).join("")}</ul>`;
  return frame(
    site,
    `<article>${cover}<h1 class="title">${esc(view.title)}</h1>${subtitle}${byline}<div class="body">${view.bodyHtml}</div>${tags}</article>${signupBox(site, `Get ${site.name} by email`)}`,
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
    result = `<p class="meta found">${count} found for “${esc(view.query)}”.</p><div class="found">${rows(view.rows, "stacked")}</div>`;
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

/** Margin: a quiet page of good type. The default theme. */
export const margin: Theme = {
  id: "margin",
  name: "Margin",
  fontFiles: ["source-serif-4.woff2", "source-serif-4-italic.woff2", "inter.woff2"],
  css: marginCss,
  home,
  post,
  listing,
  search,
  notFound,
  message,
};
