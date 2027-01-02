import { SITE_SCRIPT_SOURCE } from "@altpress/analytics";
import { readSiteCodeForServer, type SiteCode, withoutSwitchedOffCode } from "@altpress/core";
import type { Db } from "@altpress/db";
import { READER_HEADERS } from "./reader";

/** The three places the reader layout puts code (D-142). Each is a piece of HTML, or empty. */
export interface SiteCodeParts {
  head: string;
  bodyStart: string;
  bodyEnd: string;
}

const NONE: SiteCodeParts = { head: "", bodyStart: "", bodyEnd: "" };

/**
 * The headers of a reader page with no code from the owner. They are the strict ones, plus one
 * script: the site stats script (D-171), named by its hash, which may talk only to this site.
 */
function strictPage(): Record<string, string> {
  return {
    ...READER_HEADERS,
    "content-security-policy": `${READER_HEADERS["content-security-policy"]}; script-src ${SITE_SCRIPT_SOURCE}; connect-src 'self'`,
  };
}

/**
 * The Google Analytics start-up code. The ID was checked against its pattern, so it holds only
 * capital letters, numbers and a dash. It sets up the data layer and loads Google's script.
 */
function gaLoader(id: string): string {
  return `window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag("js",new Date());gtag("config","${id}");var s=document.createElement("script");s.async=true;s.src="https://www.googletagmanager.com/gtag/js?id=${id}";document.head.appendChild(s);`;
}

/** The Google Tag Manager start-up code, as Google gives it. The ID was checked. */
function gtmLoader(id: string): string {
  return `(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({"gtm.start":new Date().getTime(),event:"gtm.js"});var f=d.getElementsByTagName(s)[0],j=d.createElement(s);j.async=true;j.src="https://www.googletagmanager.com/gtm.js?id="+i;f.parentNode.insertBefore(j,f);})(window,document,"script","dataLayer","${id}");`;
}

/** What Tag Manager shows when a reader has JavaScript off. */
function gtmNoscript(id: string): string {
  return `<noscript><iframe src="https://www.googletagmanager.com/ns.html?id=${id}" height="0" width="0" style="display:none;visibility:hidden"></iframe></noscript>`;
}

/** The hash a content policy uses to allow one exact inline script. */
async function scriptHash(script: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(script));
  let binary = "";
  for (const byte of new Uint8Array(digest)) binary += String.fromCharCode(byte);
  return `'sha256-${btoa(binary)}'`;
}

/**
 * The code to put in a reader page, and the headers for that page (D-142).
 *
 * With nothing set, the parts are empty and the headers are the strict ones, plus the site stats
 * script, named by its hash (D-171). With only a
 * Google ID, the content policy allows only the exact start-up script (pinned by its hash) and what
 * that script loads. With any code from the owner, the policy allows inline and https scripts,
 * because the code can be anything. The owner's code is put in the page as written.
 */
export async function buildSiteCode(
  code: SiteCode,
): Promise<{ parts: SiteCodeParts; headers: Record<string, string> }> {
  const custom = code.head !== "" || code.bodyStart !== "" || code.bodyEnd !== "";
  if (code.gaId === "" && code.gtmId === "" && !custom) {
    return { parts: NONE, headers: strictPage() };
  }

  const loaders: string[] = [];
  if (code.gtmId !== "") loaders.push(gtmLoader(code.gtmId));
  if (code.gaId !== "") loaders.push(gaLoader(code.gaId));
  const parts: SiteCodeParts = {
    head: [...loaders.map((script) => `<script>${script}</script>`), code.head]
      .filter((piece) => piece !== "")
      .join("\n"),
    bodyStart: [code.gtmId !== "" ? gtmNoscript(code.gtmId) : "", code.bodyStart]
      .filter((piece) => piece !== "")
      .join("\n"),
    bodyEnd: code.bodyEnd,
  };

  let directives: string[];
  if (custom) {
    // The owner's code can be anything, so the policy cannot name it. This is the wide setting.
    // It allows every inline script, ours included, and every https address it talks to.
    directives = ["script-src 'unsafe-inline' https:", "connect-src https:", "frame-src https:"];
  } else {
    const hashes = await Promise.all(loaders.map(scriptHash));
    directives = [
      // 'strict-dynamic' makes the browser ignore the list of hosts, so our script is named by its hash too.
      `script-src ${hashes.join(" ")} 'strict-dynamic' ${SITE_SCRIPT_SOURCE}`,
      code.gtmId !== ""
        ? "connect-src https:"
        : "connect-src https://*.google-analytics.com https://*.analytics.google.com https://*.googletagmanager.com 'self'",
      ...(code.gtmId !== "" ? ["frame-src https://www.googletagmanager.com"] : []),
    ];
  }
  const policy = `${READER_HEADERS["content-security-policy"]}; ${directives.join("; ")}`;
  return { parts, headers: { ...READER_HEADERS, "content-security-policy": policy } };
}

/**
 * For a reader page: reads the saved code and builds what the page needs. A site that is not set up
 * yet has no settings table, so any failure gives the plain strict page.
 */
export async function readerPageCode(
  db: Db,
): Promise<{ parts: SiteCodeParts; headers: Record<string, string> }> {
  try {
    // Saved Tag Manager and own code are kept but not used (D-146).
    return await buildSiteCode(withoutSwitchedOffCode(await readSiteCodeForServer(db)));
  } catch {
    return { parts: NONE, headers: strictPage() };
  }
}
