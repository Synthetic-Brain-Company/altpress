/**
 * The one look of every AltPress email. It is the same for every site and every reader theme
 * (D-182). Email apps ignore style sheets and most fonts, so the values are plain and inline.
 */
export const MAIL = {
  ink: "#1a1a1a",
  muted: "#5c5c66",
  paper: "#ffffff",
  backdrop: "#f5f4f1",
  line: "#e6e4de",
  brand: "#3f37bd",
  onBrand: "#ffffff",
  font: "Inter, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
  width: 560,
} as const;

/** A web address that is safe to put in a link or a picture: http or https only. */
export function safeWebUrl(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}

/**
 * The look of the post itself inside a newsletter. Email apps read a style block in the head, so
 * these are plain rules under `.post`. Nothing here depends on the site (D-182).
 */
export const POST_CSS = `.post{font-size:16px;line-height:26px;color:${MAIL.ink}}
.post p{margin:0 0 16px}
.post h2{margin:28px 0 12px;font-size:22px;line-height:30px;font-weight:600}
.post h3{margin:24px 0 8px;font-size:18px;line-height:26px;font-weight:600}
.post a{color:${MAIL.brand}}
.post img{max-width:100%;height:auto;border-radius:8px}
.post figure{margin:20px 0}
.post figcaption{margin-top:6px;font-size:13px;line-height:20px;color:${MAIL.muted}}
.post blockquote{margin:20px 0;padding:0 0 0 16px;border-left:3px solid ${MAIL.brand};color:${MAIL.muted}}
.post ul,.post ol{margin:0 0 16px;padding-left:24px}
.post ul[data-task-list]{list-style:none;padding-left:0}
.post li p{margin:4px 0}
.post hr{margin:24px 0;border:0;border-top:1px solid ${MAIL.line}}
.post pre{margin:0 0 16px;padding:12px;overflow:auto;background:${MAIL.backdrop};border-radius:8px;font-size:14px;line-height:22px}
.post code{font-size:14px}
.post table{width:100%;margin:16px 0;border-collapse:collapse}
.post th,.post td{padding:8px;border:1px solid ${MAIL.line};text-align:left;vertical-align:top}
.post th{background:${MAIL.backdrop}}
.post td p,.post th p{margin:0}
.post aside[data-callout]{margin:20px 0;padding:8px 16px;border-left:4px solid ${MAIL.brand};background:${MAIL.backdrop};border-radius:0 8px 8px 0}
.post aside[data-callout="warning"]{border-left-color:#b45309}`;
