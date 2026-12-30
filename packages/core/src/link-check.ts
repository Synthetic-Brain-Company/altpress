import type { Db } from "@altpress/db";
import { activityInsert } from "./activity";
import { CoreError } from "./errors";
import { type Actor, assertAllowed } from "./permissions";
import { getPublishedPost } from "./public-posts";
import { findOldLinkSlug } from "./redirects";

/** At most this many links are checked in one go. The rest are counted and left out. */
export const MAX_CHECKED_LINKS = 30;
/** A link may jump this many times before the check gives up. */
export const MAX_REDIRECTS = 3;
/** How long the check waits for one site. */
export const LINK_TIMEOUT_MS = 5000;
/** How many links are asked at the same time. */
const AT_ONCE = 5;
const USER_AGENT = "AltPress link check (a writer is checking a letter before they send it)";

/**
 * What the check found for one link.
 * - `ok`: the page answered.
 * - `broken`: the page is not there (404, 410, a server error) or a post on the site is not live.
 * - `unsure`: the site would not let a program look (401, 403, 429, 999). A reader may see it fine.
 * - `unreachable`: no answer: the site was too slow or could not be found.
 * - `skipped`: not looked at, and the note says why.
 */
export type LinkStatus = "ok" | "broken" | "unsure" | "unreachable" | "skipped";

export interface LinkResult {
  url: string;
  status: LinkStatus;
  /** The answer code of the site, when there was one. */
  code: number | null;
  /** One plain sentence for the writer. */
  note: string;
}

export interface LinkCheck {
  checkedAt: Date;
  /** How many different links the post has. */
  total: number;
  /** True when the post has more than `MAX_CHECKED_LINKS`. */
  truncated: boolean;
  links: LinkResult[];
}

export interface LinkCheckDeps {
  /** The site's own address, such as `https://example.com`. Empty when it is not set. */
  origin: string;
  /** Tests give a fake. The real one is `fetch`. It is never given a cookie or a key. */
  fetcher: typeof fetch;
}

function result(url: string, status: LinkStatus, code: number | null, note: string): LinkResult {
  return { url, status, code, note };
}

/**
 * Why a web address must not be opened from our server, or null when it may be. Only http and
 * https, no name and password in the address, no port other than the usual one, no address made of
 * numbers (it could point inside a network), and no name that is only ever inside a network.
 */
function refusal(url: URL): string | null {
  if (url.protocol !== "http:" && url.protocol !== "https:") return "It is not a web address.";
  if (url.username !== "" || url.password !== "") return "It has a name and password in it.";
  if (url.port !== "") return "It uses a port that is not the usual one.";
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  if (host.startsWith("[") || /^[\d.]+$/.test(host)) return "It is an address of numbers.";
  if (
    !host.includes(".") ||
    host === "localhost" ||
    /\.(localhost|local|internal|localdomain|lan|home|corp|intranet)$/.test(host) ||
    host.endsWith(".home.arpa")
  ) {
    return "It is a name that only works inside a private network.";
  }
  return null;
}

/** Asks for one address once. It never follows a redirect by itself, so each stop can be checked. */
async function ask(
  url: URL,
  method: "HEAD" | "GET",
  fetcher: typeof fetch,
): Promise<{ status: number; location: string | null }> {
  const response = await fetcher(url.href, {
    method,
    redirect: "manual",
    headers: {
      "user-agent": USER_AGENT,
      accept: "*/*",
      ...(method === "GET" ? { range: "bytes=0-0" } : {}),
    },
    signal: AbortSignal.timeout(LINK_TIMEOUT_MS),
  });
  // The body is never read. Nothing a site sends can be mistaken for an instruction.
  await response.body?.cancel().catch(() => {});
  return { status: response.status, location: response.headers.get("location") };
}

function isRedirect(status: number): boolean {
  return status === 301 || status === 302 || status === 303 || status === 307 || status === 308;
}

/** Opens one outside link, follows up to `MAX_REDIRECTS` redirects and says what it found. */
async function probe(raw: string, first: URL, fetcher: typeof fetch): Promise<LinkResult> {
  let url = first;
  try {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
      let answer = await ask(url, "HEAD", fetcher);
      // Many sites refuse HEAD but answer GET.
      if (answer.status >= 400) answer = await ask(url, "GET", fetcher);
      if (isRedirect(answer.status)) {
        if (answer.location === null)
          return result(raw, "broken", answer.status, "The redirect has no address.");
        let next: URL;
        try {
          next = new URL(answer.location, url);
        } catch {
          return result(
            raw,
            "broken",
            answer.status,
            "The redirect goes to an address that is not valid.",
          );
        }
        if (refusal(next) !== null) {
          return result(
            raw,
            "unsure",
            answer.status,
            "It redirects to an address that the check will not open. Open the link yourself.",
          );
        }
        url = next;
        continue;
      }
      return classify(raw, answer.status, hop > 0 ? url : null);
    }
    return result(raw, "broken", null, "It redirects too many times.");
  } catch (problem) {
    const slow =
      problem instanceof Error &&
      (problem.name === "TimeoutError" || problem.name === "AbortError");
    return result(
      raw,
      "unreachable",
      null,
      slow
        ? "The site took too long to answer."
        : "The site could not be reached. The name may be wrong.",
    );
  }
}

function classify(raw: string, code: number, movedTo: URL | null): LinkResult {
  if (code >= 200 && code < 300) {
    const note = movedTo ? `It works. It redirects to ${movedTo.href.slice(0, 200)}.` : "It works.";
    return result(raw, "ok", code, note);
  }
  if (code === 401 || code === 403 || code === 429 || code === 999) {
    return result(
      raw,
      "unsure",
      code,
      "The site did not let the check look at the page. Open the link yourself.",
    );
  }
  if (code === 404 || code === 410) return result(raw, "broken", code, "The page was not found.");
  if (code >= 500) return result(raw, "broken", code, "The site has an error.");
  return result(raw, "broken", code, "The site did not give the page.");
}

/**
 * A link to the writer's own site. It is looked up in the database, not fetched: a post is live
 * when it is published and not deleted, and an old address that was kept for a live post counts
 * too. Only one-part addresses (`/some-post`) are looked up. Other pages of the site are not.
 */
async function ownSite(db: Db, raw: string, url: URL): Promise<LinkResult> {
  if (url.pathname === "/" || url.pathname === "")
    return result(raw, "ok", null, "It is your home page.");
  const parts = url.pathname.split("/").filter((part) => part !== "");
  if (parts.length !== 1) {
    return result(
      raw,
      "skipped",
      null,
      "A page of your own site. The check looks up posts by address only.",
    );
  }
  let slug: string;
  try {
    slug = decodeURIComponent(parts[0] ?? "");
  } catch {
    return result(raw, "broken", 404, "The address is not valid.");
  }
  if (await getPublishedPost(db, slug)) return result(raw, "ok", null, "A live post on your site.");
  if (await findOldLinkSlug(db, url.pathname)) {
    return result(raw, "ok", null, "An old address. It leads to a live post.");
  }
  return result(
    raw,
    "broken",
    404,
    "No live post has this address. The post may be a draft, scheduled or in the trash, or the address may be wrong.",
  );
}

async function checkOne(db: Db, raw: string, deps: LinkCheckDeps): Promise<LinkResult> {
  if (/^mailto:/i.test(raw)) return result(raw, "skipped", null, "Email links are not checked.");
  if (raw.startsWith("#")) {
    return result(raw, "skipped", null, "A link inside the page. It is left out of the email.");
  }
  let url: URL;
  try {
    url = new URL(raw, deps.origin === "" ? undefined : deps.origin);
  } catch {
    return result(
      raw,
      "skipped",
      null,
      "The address of your site is not set, so this link cannot be checked.",
    );
  }
  if (deps.origin !== "" && url.origin === deps.origin) return ownSite(db, raw, url);
  const why = refusal(url);
  if (why !== null) return result(raw, "skipped", null, `Not checked. ${why}`);
  return probe(raw, url, deps.fetcher);
}

/**
 * Checks the links of a letter before the writer sends it (D-137). Only a person can start it, it
 * only reads, and it never blocks anything: the answer is advice. `urls` are the post's links (the
 * caller reads them from the post). Links to the writer's own site are looked up in the database.
 * Links to other sites are asked from our server with a short wait, a few at a time, with no
 * cookie and no key, and the answer is never read, only its code. Nothing is kept, and the
 * activity log gets the counts and no address.
 */
export async function checkLinks(
  db: Db,
  actor: Actor,
  postId: string,
  urls: readonly string[],
  deps: LinkCheckDeps,
): Promise<LinkCheck> {
  assertAllowed(actor, "agents.run");
  if (actor.type !== "user") {
    throw new CoreError("not_allowed", "Only a person can check the links of a letter.");
  }
  const unique = [...new Set(urls)];
  const chosen = unique.slice(0, MAX_CHECKED_LINKS);
  const links: LinkResult[] = [];
  for (let at = 0; at < chosen.length; at += AT_ONCE) {
    const batch = chosen.slice(at, at + AT_ONCE);
    links.push(...(await Promise.all(batch.map((raw) => checkOne(db, raw, deps)))));
  }
  const count = (status: LinkStatus) => links.filter((link) => link.status === status).length;
  await activityInsert(db, actor, {
    action: "newsletter.links_checked",
    targetType: "post",
    targetId: postId,
    details: {
      checked: links.length,
      broken: count("broken"),
      unsure: count("unsure"),
      unreachable: count("unreachable"),
      skipped: count("skipped"),
    },
  });
  return {
    checkedAt: new Date(),
    total: unique.length,
    truncated: unique.length > chosen.length,
    links,
  };
}
