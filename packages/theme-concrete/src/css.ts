import type { RenderOptions } from "@altpress/theme-kit";
import { PALETTE } from "./colours";

const pair = (colour: { light: string; dark: string }) =>
  `light-dark(${colour.light},${colour.dark})`;

/**
 * The CSS of Concrete: heavy type, 3 pixel borders, hard shadows, black and yellow. One file for
 * light and dark: the colours use `light-dark()` and the mode follows the reader's device. The
 * owner's accent is ignored. A card moves 4 pixels on hover, with no easing, and only when the
 * reader has not asked for less movement.
 */
export function concreteCss(options: RenderOptions): string {
  const font = (name: string) => options.fontUrls[name] ?? "";
  return `
@font-face{font-family:"Archivo Black";src:url(${font("archivo-black.woff2")}) format("woff2");font-weight:400;font-style:normal;font-display:swap}
@font-face{font-family:Archivo;src:url(${font("archivo.woff2")}) format("woff2");font-weight:400 700;font-style:normal;font-display:swap}
@font-face{font-family:"JetBrains Mono";src:url(${font("jetbrains-mono.woff2")}) format("woff2");font-weight:400 700;font-style:normal;font-display:swap}
:root{color-scheme:light dark;--bg:${pair(PALETTE.background)};--surface:${pair(PALETTE.surface)};--text:${pair(PALETTE.text)};--grey:${pair(PALETTE.grey)};--yellow:${pair(PALETTE.yellow)};--red:${pair(PALETTE.red)};--black:${pair(PALETTE.black)};--head:"Archivo Black",Archivo,Impact,sans-serif;--body:Archivo,system-ui,-apple-system,"Segoe UI",sans-serif;--mono:"JetBrains Mono",ui-monospace,Menlo,Consolas,monospace}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--text);font:400 19px/1.55 var(--body)}
.wrap{max-width:1120px;margin:0 auto;padding:0 32px}
a{color:var(--text);text-decoration:underline;text-decoration-thickness:2px;text-underline-offset:3px}
a:hover{text-decoration-thickness:4px}
:focus-visible{outline:4px solid var(--red);outline-offset:3px}
.skip{position:absolute;left:16px;top:-80px;padding:8px 16px;background:var(--yellow);color:var(--black);font:700 14px/1.4 var(--mono);border:3px solid var(--black);z-index:1}
.skip:focus{top:16px}
.mono{font:400 13px/1.5 var(--mono)}
header.site{border-bottom:3px solid var(--text)}
header.site .wrap{display:flex;align-items:center;gap:24px;padding-top:24px;padding-bottom:24px}
header.site .name{font:400 30px/1.1 var(--head);color:var(--text);text-decoration:none}
header.site nav.wide{display:flex;margin:0 auto}
header.site nav.wide a{padding:6px 12px;border:3px solid var(--text);margin-left:-3px;background:var(--surface);color:var(--text);font:400 13px/1.5 var(--mono);text-decoration:none}
header.site nav.wide a:first-child{margin-left:0}
header.site nav.wide a:hover{text-decoration:underline}
header.site nav.wide a[aria-current="page"]{background:var(--text);color:var(--bg)}
header.site .tools{display:flex;align-items:center;gap:16px;margin-left:auto}
header.site .tools nav a{font:400 13px/1.5 var(--mono)}
a.join,button,.button{display:inline-block;padding:8px 16px;border:3px solid var(--black);background:var(--yellow);color:var(--black);font:700 13px/1.5 var(--mono);text-decoration:none;cursor:pointer}
a.join:hover,button:hover,.button:hover{text-decoration:underline}
header.site details{display:none;margin-left:auto}
header.site summary{display:inline-block;padding:6px 12px;border:3px solid var(--text);background:var(--surface);font:700 13px/1.5 var(--mono);cursor:pointer;list-style:none}
header.site summary::-webkit-details-marker{display:none}
header.site details nav{display:flex;flex-direction:column;margin-top:8px;border:3px solid var(--text);background:var(--surface)}
header.site details nav a{padding:12px 16px;border-top:3px solid var(--text);font:400 13px/1.5 var(--mono)}
header.site details nav a:first-child{border-top:0}
main{padding:48px 0 64px}
.title{margin:0 0 16px;font:400 clamp(40px,8vw,80px)/1.02 var(--head);letter-spacing:-0.01em}
.lead{margin:0 0 24px;max-width:44em;color:var(--grey);font-size:20px;line-height:1.55}
.meta{margin:0;font:400 13px/1.5 var(--mono);color:var(--grey)}
.tag{display:inline-block;padding:0 8px;border:3px solid var(--black);background:var(--yellow);color:var(--black);font:700 13px/1.5 var(--mono)}
.box{border:3px solid var(--text);background:var(--surface)}
.card{display:block;border:3px solid var(--text);background:var(--surface);box-shadow:8px 8px 0 var(--text)}
.lead-story{padding:32px;margin:0 8px 8px 0}
.lead-story h2{margin:16px 0;font:400 clamp(34px,6vw,60px)/1.02 var(--head)}
.lead-story h2 a{color:var(--text);text-decoration:none}
.lead-story h2 a:hover{text-decoration:underline;text-decoration-thickness:4px}
.lead-story p.sum{margin:0 0 16px;max-width:36em;color:var(--grey)}
.lead-story .meta{margin-bottom:24px}
.section{margin:64px 0 0;font:400 clamp(28px,5vw,40px)/1.1 var(--head)}
ol.index,ul.index{list-style:none;margin:16px 0 0;padding:0;border-top:3px solid var(--text)}
.index li{display:grid;grid-template-columns:48px 120px 1fr auto;gap:16px;align-items:center;padding:16px 0;border-bottom:3px solid var(--text)}
.index .num{font:400 13px/1.5 var(--mono);color:var(--grey)}
.index .cat a,.index .cat span{display:inline-block;padding:0 8px;background:var(--text);color:var(--bg);font:400 13px/1.5 var(--mono);text-decoration:none}
.index h3{margin:0;font:400 21px/1.25 var(--head)}
.index h3 a{color:var(--text)}
.index .sum{margin:4px 0 0;color:var(--grey);font-size:17px;line-height:1.5}
.index .when{font:400 13px/1.5 var(--mono);color:var(--grey);white-space:nowrap}
.more{margin:32px 0 0;font:700 14px/1.5 var(--mono)}
.signup{margin:48px 0 0;padding:32px;border:3px solid var(--black);background:var(--yellow);color:var(--black)}
.signup h2{margin:0 0 8px;font:400 clamp(26px,4vw,36px)/1.1 var(--head)}
.signup p{margin:0 0 16px;max-width:40em}
.signup .note{margin:12px 0 0;font:400 13px/1.5 var(--mono)}
.signup a{color:var(--black)}
form.inline{display:flex;gap:0;max-width:640px}
form.inline input[type="email"],form.inline input[type="search"],.field{flex:1;min-width:0;min-height:48px;padding:8px 12px;font:400 14px/1.4 var(--mono);color:#000;background:#fff;border:3px solid var(--black);border-right:0;border-radius:0}
form.inline button{border-radius:0;background:var(--black);color:var(--yellow)}
.wrap>form.inline input,.plain input[type="email"]{border-color:var(--text)}
.wrap>form.inline button{border-color:var(--text);background:var(--text);color:var(--bg)}
article .head{padding:32px;margin:0 8px 8px 0}
article .head h1{margin:8px 0 16px;font:400 clamp(36px,7vw,64px)/1.02 var(--head);letter-spacing:-0.01em}
article .head .lead{margin:0}
.cover{display:block;max-width:100%;height:auto;margin:32px 0 0;border:3px solid var(--text);background:var(--surface)}
.cols{display:grid;grid-template-columns:220px minmax(0,1fr);gap:48px;margin-top:48px}
.side{align-self:start;font:400 13px/1.5 var(--mono)}
.side h2{margin:0 0 8px;padding-bottom:8px;border-bottom:3px solid var(--text);font:700 13px/1.5 var(--mono)}
.side ul{list-style:none;margin:0 0 24px;padding:0}
.side li{margin:0 0 8px}
.side a{color:var(--text)}
.body{max-width:34em}
.body>*{margin:0}
.body>*+*{margin-top:20px}
.body a{color:var(--text)}
.body h2{margin-top:48px;padding-top:16px;border-top:3px solid var(--text);font:400 28px/1.2 var(--head)}
.body h3{margin-top:32px;font:700 22px/1.3 var(--body)}
.body h4,.body h5,.body h6{margin-top:24px;font:700 19px/1.4 var(--body)}
.body ul,.body ol{padding-left:0;list-style:none}
.body ul li{position:relative;padding-left:24px}
.body ul li::before{content:"";position:absolute;left:0;top:0.6em;width:10px;height:10px;background:var(--text)}
.body ol{counter-reset:n}
.body ol li{position:relative;padding-left:32px;counter-increment:n}
.body ol li::before{content:counter(n) ".";position:absolute;left:0;font:700 14px/2 var(--mono)}
.body li+li{margin-top:8px}
.body blockquote{padding:16px 24px;border:3px solid var(--text);border-left-width:12px;background:var(--surface);font:700 22px/1.35 var(--body)}
.body blockquote p{margin:0}
.body figure{margin-left:0;margin-right:0}
.body img{display:block;max-width:100%;height:auto;border:3px solid var(--text)}
.body hr{border:0;border-top:3px solid var(--text);margin:40px 0}
.body pre{overflow-x:auto;padding:16px;background:var(--surface);border:3px solid var(--text);font:400 14px/1.6 var(--mono)}
.body code{font:400 0.85em var(--mono)}
.body ul[data-task-list]{list-style:none;padding-left:0}
.body ul[data-task-list] li{padding-left:0}
.body ul[data-task-list] li::before{content:none}
.body [data-task-list] p,.body td p,.body th p{margin:0}
.body [data-table]{overflow-x:auto}
.body table{border-collapse:collapse;width:100%;font:400 15px/1.5 var(--body)}
.body th,.body td{padding:8px 12px;border:3px solid var(--text);text-align:left;vertical-align:top}
.body th{background:var(--yellow);color:var(--black);font-weight:700}
.body aside[data-callout]{padding:16px 24px;border:3px solid var(--text);border-left-width:12px;background:var(--surface)}
.body aside[data-callout="warning"]{background:var(--yellow);color:var(--black)}
.body aside[data-callout]>*{margin:0}
.body aside[data-callout]>*+*{margin-top:12px}
ul.tags{display:flex;flex-wrap:wrap;gap:8px;list-style:none;margin:32px 0 0;padding:0}
ul.tags a{display:inline-block;padding:2px 8px;border:3px solid var(--text);background:var(--surface);font:400 13px/1.5 var(--mono);text-decoration:none}
ul.tags a:hover{text-decoration:underline}
.found mark{background:var(--yellow);color:var(--black)}
.results{margin-top:32px}
.plain{max-width:640px}
.plain p{margin:0 0 16px}
.plain label{font:400 14px/1.5 var(--mono)}
.plain input[type="email"]{min-height:48px;padding:8px 12px;font:400 14px/1.4 var(--mono);color:var(--text);background:var(--surface);border:3px solid var(--text);border-radius:0}
.plain input[type="checkbox"]{width:22px;height:22px;margin-right:8px;vertical-align:middle;accent-color:var(--text)}
.plain button{background:var(--yellow);color:var(--black)}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
footer.site{background:var(--black);color:#F5F5F5;border-top:3px solid var(--text)}
footer.site .wrap{display:flex;flex-wrap:wrap;gap:16px 48px;justify-content:space-between;padding-top:40px;padding-bottom:48px}
footer.site .name{margin:0 0 8px;font:400 24px/1.2 var(--head)}
footer.site p.small{margin:0;font:400 13px/1.5 var(--mono)}
footer.site ul{display:flex;flex-wrap:wrap;gap:8px 24px;list-style:none;margin:0;padding:0}
footer.site a{color:#F5F5F5;font:400 13px/1.5 var(--mono)}
@media (hover:hover) and (prefers-reduced-motion:no-preference){
.card:hover{transform:translate(4px,4px);box-shadow:4px 4px 0 var(--text)}
}
@media (max-width:719px){
body{font-size:18px}
.wrap{padding:0 16px}
header.site nav.wide,header.site .tools{display:none}
header.site details{display:block}
header.site .wrap{padding-top:16px;padding-bottom:16px}
main{padding:32px 0 48px}
.lead-story,article .head{padding:20px}
.cols{display:block;margin-top:32px}
.side{margin-bottom:32px}
.index li{grid-template-columns:40px 1fr;gap:8px 12px}
.index li>*{grid-column:2}
.index li>.num{grid-column:1;grid-row:1 / span 3}
.index .cat{justify-self:start}
.signup{padding:20px}
form.inline{flex-direction:column}
form.inline input[type="email"],form.inline input[type="search"]{border-right:3px solid var(--black)}
form.inline button{width:100%}
}
`.replace(/\n/g, "");
}
