import { safeUrl } from "./doc";
import { escapeHtml, renderHtml } from "./html";
import { excerpt, renderText } from "./text";

/** Resend swaps this for each reader's own one-click unsubscribe address when it sends. */
export const UNSUBSCRIBE_PLACEHOLDER = "{{{RESEND_UNSUBSCRIBE_URL}}}";

export interface EmailInput {
  title: string;
  /** The post as Tiptap JSON. */
  doc: unknown;
  siteName: string;
  /** The site address, like `https://news.example.com`. Paths in the post are made full with it. */
  origin: string;
  /** The full address of the post on the web. */
  postUrl: string;
  /** The short line some inboxes show next to the subject. Falls back to the start of the post. */
  preview?: string;
  /**
   * The sender's postal address, one line per `\n`. Email law in many places asks for it in every
   * email to readers. It is plain text from the owner, never read as HTML or as a Resend field.
   */
  postalAddress?: string;
  /**
   * The ID of the issue. When it is set, every web link in the email goes through our own
   * `/e/c/{issue}/{n}` address, so a click can be counted (D-091). The link holds only the issue
   * and the number of the link: never a reader, never an address. There is no open pixel, because
   * a pixel needs the reader's consent and one broadcast has the same HTML for everyone.
   */
  trackIssueId?: string;
  /**
   * Builds the whole page from the cleaned parts. The Worker passes the AltPress email frame
   * (D-183). Without it, a plain built-in page is used. Click tracking runs on what it returns.
   */
  frame?: (parts: EmailFrameParts) => string;
}

/** What a page builder gets. The text is plain (not escaped). The body is cleaned HTML. */
export interface EmailFrameParts {
  title: string;
  siteName: string;
  preview: string;
  origin: string;
  postUrl: string;
  /** The postal address, one line each, with empty lines gone. */
  addressLines: string[];
  /** The post as email HTML. Braces are already written as codes, so Resend reads none of them. */
  bodyHtml: string;
  /** Where Resend puts each reader's own one-click unsubscribe address. */
  unsubscribeUrl: string;
}

export interface RenderedEmail {
  html: string;
  text: string;
  /** The web addresses that were replaced, by position (the first is number 1). Empty without `trackIssueId`. */
  links: string[];
}

const UNESCAPES: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
};

/**
 * Replaces each web link with our own counting address. The same address twice is one link. The
 * unsubscribe link and anything that is not http or https stay as they are.
 */
function trackLinks(html: string, origin: string, issueId: string) {
  const links: string[] = [];
  const tracked = html.replace(/<a href="(https?:\/\/[^"]*)"/g, (whole, escaped: string) => {
    // The reader's own choices page is not a story to count.
    if (escaped === `${origin}/preferences`) return whole;
    const url = escaped.replace(/&(?:amp|lt|gt|quot|#39);/g, (code) => UNESCAPES[code] ?? code);
    let position = links.indexOf(url) + 1;
    if (position === 0) position = links.push(url);
    return `<a href="${origin}/e/c/${issueId}/${position}"`;
  });
  return { html: tracked, links };
}

function cleanOrigin(value: string): string {
  const origin = value.replace(/\/+$/, "");
  if (!/^https?:\/\/[A-Za-z0-9.-]+(:\d{1,5})?$/.test(origin)) {
    throw new TypeError("The site address must be like https://news.example.com, with no path.");
  }
  return origin;
}

/** The post must be on the site itself, so a mail can never link a reader somewhere else by mistake. */
function cleanPostUrl(value: string, origin: string): string {
  if (!value.startsWith(`${origin}/`) || safeUrl(value) === null) {
    throw new TypeError("The post address must be a full address on the site.");
  }
  return value;
}

function cleanIssueId(value: string): string {
  if (!/^[0-9A-Za-z_]{1,64}$/.test(value)) {
    throw new TypeError("The issue ID is not valid.");
  }
  return value;
}

// Resend fills in anything written as {{{name}}}. A writer's own words must not be read that way,
// so every brace in the writer's text is written as a code. Only our unsubscribe link keeps its braces.
function holdBraces(html: string): string {
  return html.replace(/\{/g, "&#123;");
}

function holdBracesInText(text: string): string {
  return text.replace(/\{\{\{/g, "{\u200b{\u200b{");
}

const STYLE = `body{margin:0;background:#f6f6f4}
.wrap{max-width:600px;margin:0 auto;padding:24px;background:#ffffff;color:#1a1a1a;font-family:Inter,Arial,Helvetica,sans-serif;font-size:16px;line-height:1.6}
.wrap h1{font-size:28px;line-height:1.25;margin:0 0 16px}
.wrap h1 a{color:#1a1a1a;text-decoration:none}
.wrap a{color:#3f37bd}
.wrap img{max-width:100%;height:auto}
.wrap figure{margin:16px 0}
.wrap blockquote{margin:16px 0;padding-left:16px;border-left:3px solid #d8d8d4;color:#4a4a47}
.wrap pre{overflow:auto;padding:12px;background:#f1f1ee}
.wrap ul[data-task-list]{list-style:none;padding-left:0}
.wrap li p{margin:4px 0}
.wrap table{border-collapse:collapse;width:100%;margin:16px 0}
.wrap th,.wrap td{border:1px solid #d8d8d4;padding:8px;text-align:left;vertical-align:top}
.wrap th{background:#f1f1ee}
.wrap td p,.wrap th p{margin:0}
.wrap aside[data-callout]{margin:16px 0;padding:8px 16px;border-left:4px solid #3f37bd;background:#f1f1ee}
.wrap aside[data-callout="warning"]{border-left-color:#b45309}
.foot{margin-top:32px;padding-top:16px;border-top:1px solid #e4e4e0;color:#6b6b66;font-size:13px}`;

/**
 * The post as an email: HTML and plain text (docs/ARCHITECTURE.md > How a newsletter issue goes
 * out). It is always light, as the design says. It holds no script, no tracking pixel and no
 * outside picture: the same cleaning as the reader site, plus full addresses.
 *
 * The one place braces are kept is the unsubscribe link. The plain text drops the links inside the
 * post and keeps the address of the post on the web.
 */
export function renderEmail(input: EmailInput): RenderedEmail {
  const origin = cleanOrigin(input.origin);
  const postUrl = cleanPostUrl(input.postUrl, origin);
  const preview = (input.preview ?? "").trim() || excerpt(input.doc, 140);
  const body = holdBraces(renderHtml(input.doc, { origin, emailPictures: true }));
  const title = holdBraces(escapeHtml(input.title));
  const site = holdBraces(escapeHtml(input.siteName));
  const addressLines = (input.postalAddress ?? "")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");

  const page = input.frame
    ? input.frame({
        title: input.title,
        siteName: input.siteName,
        preview,
        origin,
        postUrl,
        addressLines,
        bodyHtml: body,
        unsubscribeUrl: UNSUBSCRIBE_PLACEHOLDER,
      })
    : [
        "<!doctype html>",
        '<html lang="en">',
        "<head>",
        '<meta charset="utf-8">',
        '<meta name="viewport" content="width=device-width, initial-scale=1">',
        '<meta name="color-scheme" content="light">',
        '<meta name="supported-color-schemes" content="light">',
        `<title>${title}</title>`,
        `<style>${STYLE}</style>`,
        "</head>",
        '<body style="margin:0;background:#f6f6f4">',
        `<div style="display:none;max-height:0;overflow:hidden;opacity:0">${holdBraces(escapeHtml(preview))}</div>`,
        '<div class="wrap" style="max-width:600px;margin:0 auto;padding:24px;background:#ffffff;color:#1a1a1a;font-family:Inter,Arial,Helvetica,sans-serif;font-size:16px;line-height:1.6">',
        `<h1><a href="${escapeHtml(postUrl)}">${title}</a></h1>`,
        body,
        '<div class="foot">',
        `<p>You get this email because you signed up for ${site}. <a href="${escapeHtml(postUrl)}">Read it on the web</a>.</p>`,
        ...(addressLines.length > 0
          ? [`<p>${addressLines.map((line) => holdBraces(escapeHtml(line))).join("<br>")}</p>`]
          : []),
        `<p><a href="${origin}/preferences">Email choices</a> · <a href="${UNSUBSCRIBE_PLACEHOLDER}">Unsubscribe</a></p>`,
        "</div>",
        "</div>",
        "</body>",
        "</html>",
      ].join("\n");
  const tracking =
    input.trackIssueId === undefined
      ? { html: page, links: [] as string[] }
      : trackLinks(page, origin, cleanIssueId(input.trackIssueId));
  const html = tracking.html;

  const text = [
    holdBracesInText(input.title),
    "",
    holdBracesInText(renderText(input.doc)),
    "",
    "--",
    `You get this email because you signed up for ${holdBracesInText(input.siteName)}.`,
    `Read it on the web: ${postUrl}`,
    `Your email choices: ${origin}/preferences`,
    ...addressLines.map((line) => holdBracesInText(line)),
    `Unsubscribe: ${UNSUBSCRIBE_PLACEHOLDER}`,
  ].join("\n");

  return { html, text, links: tracking.links };
}
