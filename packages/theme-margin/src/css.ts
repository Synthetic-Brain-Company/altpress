import type { RenderOptions } from "@altpress/theme-kit";
import { ACCENTS, PALETTE } from "./colours";

const pair = (colour: { light: string; dark: string }) =>
  `light-dark(${colour.light},${colour.dark})`;

/**
 * The CSS of Margin. One file for light and dark: the colours use `light-dark()`, and the mode
 * follows the reader's device. No switch, no cookie, no storage. Nothing moves.
 */
export function marginCss(options: RenderOptions): string {
  const accent = ACCENTS[options.accent];
  const font = (name: string) => options.fontUrls[name] ?? "";
  return `
@font-face{font-family:"Source Serif 4";src:url(${font("source-serif-4.woff2")}) format("woff2");font-weight:400 600;font-style:normal;font-display:swap}
@font-face{font-family:"Source Serif 4";src:url(${font("source-serif-4-italic.woff2")}) format("woff2");font-weight:400;font-style:italic;font-display:swap}
@font-face{font-family:Inter;src:url(${font("inter.woff2")}) format("woff2");font-weight:400 600;font-style:normal;font-display:swap}
:root{color-scheme:light dark;--bg:${pair(PALETTE.background)};--surface:${pair(PALETTE.surface)};--text:${pair(PALETTE.text)};--grey:${pair(PALETTE.grey)};--line:${pair(PALETTE.line)};--field:${pair(PALETTE.field)};--accent:${pair(accent.colour)};--on-accent:${pair(accent.onColour)};--serif:"Source Serif 4",Georgia,"Times New Roman",serif;--sans:Inter,system-ui,-apple-system,"Segoe UI",sans-serif}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--text);font:400 20px/1.7 var(--serif)}
.page{--title:var(--serif)}
.page.sans-titles{--title:var(--sans)}
.wrap{max-width:768px;margin:0 auto;padding:0 24px}
a{color:var(--accent);text-decoration:underline;text-decoration-thickness:1px;text-underline-offset:3px}
a:hover{text-decoration-thickness:2px}
:focus-visible{outline:3px solid var(--accent);outline-offset:2px}
.skip{position:absolute;left:16px;top:-80px;padding:8px 16px;background:var(--bg);color:var(--text);font:600 14px/1.4 var(--sans);border:2px solid var(--text);z-index:1}
.skip:focus{top:16px}
.small{font:400 14px/1.5 var(--sans);color:var(--grey)}
.label{margin:0 0 8px;font:400 13px/1.5 var(--sans);color:var(--grey)}
header.site{display:flex;align-items:center;gap:24px;padding:24px 0}
header.site .name{font:600 21px/1.3 var(--serif);color:var(--text);text-decoration:none}
header.site .name:hover{text-decoration:underline}
header.site nav{display:flex;gap:24px;margin-left:auto}
header.site nav a,header.site summary{font:400 14px/1.5 var(--sans);color:var(--grey);text-decoration:none}
header.site nav a:hover{color:var(--text);text-decoration:underline}
header.site nav a[aria-current="page"]{color:var(--text)}
header.site a.join{font:600 14px/1.5 var(--sans);color:var(--accent);text-decoration:none}
header.site a.join:hover{text-decoration:underline}
header.site details{margin-left:auto}
header.site summary{cursor:pointer;padding:8px 0;list-style:none}
header.site summary::-webkit-details-marker{display:none}
header.site details nav{flex-direction:column;gap:0;margin:0;padding:8px 0}
header.site details nav a{padding:12px 0}
header.site .narrow{display:none}
main{padding:32px 0 64px}
h1.title,.title{font-family:var(--title);font-weight:600;letter-spacing:-0.01em}
h1.title{margin:0 0 16px;font-size:clamp(32px,6vw,42px);line-height:1.15}
.lead{margin:0 0 24px;color:var(--grey);font-size:20px;line-height:1.6}
.meta{margin:0;font:400 13px/1.5 var(--sans);color:var(--grey)}
.byline{display:flex;align-items:center;gap:12px;margin:24px 0 40px}
.byline .dot{display:grid;place-items:center;flex:none;width:32px;height:32px;border-radius:50%;background:var(--line);color:var(--text);font:600 12px/1 var(--sans)}
.byline .who{margin:0;font:600 14px/1.4 var(--sans)}
.cover{display:block;max-width:100%;height:auto;margin:0 0 32px}
.body{max-width:32em}
.body>*{margin:0}
.body>*+*{margin-top:20px}
.body h2{margin-top:40px;font:600 26px/1.3 var(--title);letter-spacing:-0.005em}
.body h3{margin-top:32px;font:600 22px/1.3 var(--title)}
.body h4,.body h5,.body h6{margin-top:24px;font:600 20px/1.4 var(--title)}
.body ul,.body ol{padding-left:24px}
.body li+li{margin-top:8px}
.body blockquote{padding-left:20px;border-left:2px solid var(--text);font-style:italic}
.body figure{margin-left:0;margin-right:0}
.body img{display:block;max-width:100%;height:auto}
.body hr{border:0;border-top:1px solid var(--line);margin:40px 0}
.body pre{overflow-x:auto;padding:16px;background:var(--surface);border:1px solid var(--line);font:400 15px/1.6 ui-monospace,Menlo,Consolas,monospace}
.body code{font:400 0.85em ui-monospace,Menlo,Consolas,monospace}
.body ul[data-task-list]{list-style:none;padding-left:0}
.body [data-task-list] p,.body td p,.body th p{margin:0}
.body [data-table]{overflow-x:auto}
.body table{border-collapse:collapse;width:100%;font:400 16px/1.5 var(--sans)}
.body th,.body td{padding:8px 12px;border:1px solid var(--line);text-align:left;vertical-align:top}
.body th{background:var(--surface);font-weight:600}
.body aside[data-callout]{padding:16px 20px;border-left:4px solid var(--accent);background:var(--surface)}
.body aside[data-callout="warning"]{border-left-color:var(--text)}
.body aside[data-callout]>*{margin:0}
.body aside[data-callout]>*+*{margin-top:12px}
ul.tags{display:flex;flex-wrap:wrap;gap:8px;list-style:none;margin:32px 0 0;padding:0}
ul.tags a{display:inline-block;padding:4px 12px;border:1px solid var(--field);border-radius:4px;color:var(--grey);font:400 13px/1.5 var(--sans);text-decoration:none}
ul.tags a:hover{color:var(--text);text-decoration:underline}
ul.rows{list-style:none;margin:0;padding:0}
ul.rows>li{padding:20px 0;border-bottom:1px solid var(--line)}
ul.rows>li:first-child{border-top:1px solid var(--line)}
.row{display:grid;grid-template-columns:120px 1fr;gap:16px}
.row .when{padding-top:6px;font:400 13px/1.5 var(--sans);color:var(--grey)}
.row h2,.row h3{margin:0;font:600 21px/1.35 var(--title)}
.row h2 a,.row h3 a{color:var(--text);text-decoration:none}
.row h2 a:hover,.row h3 a:hover{text-decoration:underline;text-decoration-thickness:2px}
.row p.sum{margin:4px 0 0;color:var(--grey);font-size:17px;line-height:1.6}
.row p.meta{margin-top:8px}
.row mark,.found mark{background:color-mix(in srgb,var(--accent) 22%,transparent);color:var(--text)}
.stacked.row{display:block}
.more{margin:32px 0 0;font:400 15px/1.5 var(--sans)}
.signup{margin:32px 0;padding:24px 0;border-top:1px solid var(--line);border-bottom:1px solid var(--line)}
.signup h2{margin:0 0 4px;font:600 15px/1.5 var(--sans)}
.signup p{margin:0 0 16px;color:var(--grey);font-size:17px;line-height:1.6}
.signup .note{margin:8px 0 0;font:400 13px/1.5 var(--sans)}
form.inline{display:flex;gap:8px;max-width:520px}
form.inline input[type="email"],form.inline input[type="search"],.field{flex:1;min-width:0;min-height:44px;padding:8px 12px;font:400 16px/1.4 var(--sans);color:var(--text);background:var(--surface);border:1px solid var(--field);border-radius:6px}
button,.button{min-height:44px;padding:8px 16px;font:600 15px/1.4 var(--sans);color:var(--on-accent);background:var(--accent);border:0;border-radius:6px;cursor:pointer;text-decoration:none}
button:hover{text-decoration:underline}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.results{margin-top:24px}
.plain p{margin:0 0 16px}
.plain form p{margin:0 0 16px}
.plain label{font:400 16px/1.5 var(--sans)}
.plain input[type="email"]{min-height:44px;padding:8px 12px;font:400 16px/1.4 var(--sans);color:var(--text);background:var(--surface);border:1px solid var(--field);border-radius:6px}
.plain input[type="checkbox"]{width:20px;height:20px;margin-right:8px;vertical-align:middle;accent-color:var(--accent)}
footer.site{padding:40px 0 48px;border-top:1px solid var(--line)}
footer.site .name{margin:0 0 4px;font:600 16px/1.4 var(--serif)}
footer.site p.small{margin:0 0 16px}
footer.site ul{display:flex;flex-wrap:wrap;gap:8px 24px;list-style:none;margin:0;padding:0}
footer.site a{font:400 14px/1.5 var(--sans);color:var(--grey);text-decoration:none}
footer.site a:hover{color:var(--text);text-decoration:underline}
@media (max-width:719px){
body{font-size:19px}
header.site .wide{display:none}
header.site .narrow{display:block}
header.site a.join{display:none}
.row{display:block}
.row .when{padding:0 0 4px}
form.inline{flex-direction:column}
form.inline button{width:100%}
.signup{margin:24px 0}
}
`.replace(/\n/g, "");
}
