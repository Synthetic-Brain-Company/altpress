import { fingerprint } from "@altpress/crypto";

// The facts kept about one visit to a reader page, and the script that reports them
// (docs/ANALYTICS.md > Site script). Nothing here reads, keeps or logs a reader's address: the
// address goes into a one-way hash that changes every day, and the hash is all that is kept.

export const SITE_VIEW_PATH = "/e/v";
export const SITE_PING_PATH = "/e/p";

/** Addresses that are not reader pages: the dashboard, the API, and links that hold a secret. */
const NOT_A_READER_PAGE =
  /^\/(admin|api|auth|authorize|e|media|mcp|webhooks|confirm|unsubscribe|preferences|subscribe)(\/|$)/;

/**
 * The path of a page, for counting: no query, no part after `#`, no slash at the end. Gives null
 * for anything that is not a path on a reader page, so a forged request cannot fill the table
 * with other text, and the links that hold a token are never counted.
 */
export function cleanPath(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length === 0 || raw.length > 1000) return null;
  if (!raw.startsWith("/") || raw.startsWith("//")) return null;
  for (const character of raw) {
    const code = character.charCodeAt(0);
    if (code < 32 || code === 127 || character === "\\") return null;
  }
  const path = (raw.split(/[?#]/, 1)[0] ?? "").replace(/(.)\/+$/, "$1");
  if (path.length === 0 || path.length > 200) return null;
  if (NOT_A_READER_PAGE.test(path)) return null;
  return path;
}

/** The host a visitor came from, without `www.`. Null for the same site, no referrer or a bad one. */
export function referrerHost(raw: unknown, siteHost: string): string | null {
  if (typeof raw !== "string" || raw === "") return null;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const host = url.hostname.toLowerCase().replace(/^www\./, "");
  if (host === "" || host.length > 100) return null;
  if (host === siteHost.toLowerCase().replace(/^www\./, "")) return null;
  return host;
}

export type DeviceClass = "mobile" | "tablet" | "desktop";

/** A coarse kind of device from the browser name. The browser name itself is not kept. */
export function deviceClass(userAgent: string): DeviceClass {
  if (/ipad|tablet|android(?!.*mobile)/i.test(userAgent)) return "tablet";
  if (/mobi|iphone|ipod|android/i.test(userAgent)) return "mobile";
  return "desktop";
}

/** A two letter country from Cloudflare. "XX" (unknown) and "T1" (Tor) give null. */
export function cleanCountry(raw: unknown): string | null {
  if (typeof raw !== "string" || !/^[A-Za-z]{2}$/.test(raw)) return null;
  const country = raw.toUpperCase();
  return country === "XX" ? null : country;
}

/** The day of a time in UTC, like "2027-01-02". */
export function utcDay(at: Date): string {
  return at.toISOString().slice(0, 10);
}

/**
 * A name for one visitor on one day: a one-way hash (HMAC-SHA-256 with the site's secret
 * fingerprint key) of the day, the site, the address and the browser. The day is part of it, so the
 * same person gets a new name each day and cannot be followed from one day to the next. The address
 * is used here and nowhere else.
 */
export async function visitorHash(
  fingerprintKey: string,
  day: string,
  siteHost: string,
  address: string,
  userAgent: string,
): Promise<string> {
  const hash = await fingerprint(
    fingerprintKey,
    `site-visitor|${day}|${siteHost.toLowerCase()}|${address}|${userAgent}`,
  );
  return hash.slice(0, 22);
}

/**
 * The script every reader page loads. It sets no cookie and uses no browser storage. It makes a
 * random name for the visit, tells the site about the page view, and then every 15 seconds and
 * when the reader leaves it reports how many seconds the reader was active (tab in front, and
 * something moved, scrolled or was typed in the last 30 seconds) and how far down the page they got.
 * It talks only to this site.
 */
export const SITE_SCRIPT = `(function(){
var d=document,w=window,n=navigator,i="",t=0,m=0,s=0,e=0,l=Date.now();
if(n.webdriver||!w.crypto||!n.sendBeacon)return;
var a=new Uint8Array(8);crypto.getRandomValues(a);
for(var k=0;k<8;k++)i+=("0"+a[k].toString(16)).slice(-2);
function q(u,o){n.sendBeacon(u,JSON.stringify(o))}
function f(){var h=d.documentElement.scrollHeight||1,p=(w.scrollY+w.innerHeight)/h*100;if(p>m)m=p>100?100:p}
function g(){f();var r=Math.round(m);if(t!==s||r!==e){q("${SITE_PING_PATH}",{i:i,s:t,d:r});s=t;e=r}}
function u(){l=Date.now()}
["scroll","mousemove","keydown","touchstart","click"].forEach(function(x){w.addEventListener(x,u,{passive:true})});
w.addEventListener("scroll",f,{passive:true});
d.addEventListener("visibilitychange",function(){if(d.hidden)g()});
w.addEventListener("pagehide",g);
setInterval(function(){if(!d.hidden&&Date.now()-l<3e4)t++},1e3);
setInterval(g,15e3);
f();q("${SITE_VIEW_PATH}",{i:i,p:location.pathname,r:d.referrer})
})();`;

/**
 * How the content policy of a reader page names the script above: its SHA-256 hash. The script is
 * written into each page, so the policy can allow this one script and nothing else, even when the
 * owner adds a Google ID (which needs 'strict-dynamic'). A test checks that this matches the text:
 * when you change the script, the test tells you the new value.
 */
export const SITE_SCRIPT_SOURCE = "'sha256-lUqY6PJy3XGuMP5zOFy74wDkDp5b/L/jtCYAtrc9odA='";
