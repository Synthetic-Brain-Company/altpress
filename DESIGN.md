# AltPress web app design system

Repo copy of the Claude Doc "AltPress web app design system" (revision 4), copied on 15 Dec 2026. The pictures stay in the Claude Doc and are named below in italics where they sit. **(proposed)** From now on this file is the master: change it here, in the same PR as the code, and keep the Claude Doc only as history.

The one change from the Claude Doc: it allowed 12 px all-caps labels. This file does not, to match `docs/SCREENS.md` rule 2 and `CLAUDE.md`.

Lines written as "you" or "I suggest" are notes from the planning stage to Mridu. A choice is settled only when it says Mridu confirmed it, or when it is marked confirmed in `docs/DECISIONS.md`.

---

The AltPress web app (the dashboard where writers write, send newsletters, manage subscribers and approve their AI agents) should feel like a calm, well-lit desk: quiet surfaces, one indigo accent, crisp sans-serif type, and agents that are always clearly marked. It uses one font family, Inter, plus Mukta for Indian scripts. Every choice comes with its reason, and every colour pair with its measured contrast. It shares its brand colours and status colours with the marketing site design system (the marketing site repo's DESIGN.md), so moving from the website into the product feels like one place.

## The big idea

**A calm desk where the writer is in charge.** The marketing site is the poster; the app is the workshop. It should be quiet so the writing stands out, fast so it never breaks flow, and honest about what the AI agents do.

- **Content first.** The chrome (sidebar, bars, buttons) uses soft warm greys so posts, numbers and drafts carry the eye.
- **One accent.** Indigo marks the main action and the current place. Nothing else competes with it.
- **Agents in teal, always labelled.** Anything an agent wrote or wants to do wears a teal mark, a small agent icon and the word "Agent". Nothing an agent does goes out without a human approving it.
- **Same warmth as the brand.** The greys lean slightly warm (like paper) instead of cold blue-grey, so the app feels related to the site.

Mood words: calm, clear, quick, trustworthy, warm. If a screen feels busy, cold or flashy, it is off.

## What the research says, and what we do with it

| What research found | Source | What we do in the app |
|---|---|---|
| Work feels best when the computer answers in under about 400 ms (the Doherty threshold). | [Laws of UX](https://lawsofux.com/aesthetic-usability-effect/) | Every click shows a response at once: optimistic updates, skeletons, instant button states. Anything slower than 1 second shows progress. |
| Good-looking tools feel easier to use, but looks only forgive small flaws. | [Nielsen Norman Group](https://www.nngroup.com/articles/aesthetic-usability-effect/) | Polish matters, but clear labels, readable sizes and keyboard support come first. |
| Light mode reads better for most people; some people need or prefer dark mode, and long-reading apps should offer it. | [Nielsen Norman Group on dark mode](https://www.nngroup.com/articles/dark-mode/) | Light, Dark and System themes, both fully designed. The editor reads well in both. |
| About 1 in 12 men and 1 in 200 women have colour blindness, mostly red and green. | [Colour Blind Awareness](https://www.colourblindawareness.org/colour-blindness/) | Status always has an icon and a word. Charts have labels and a table view. Chart colours were tested with colour-blind simulation. |
| Toasts are easy to miss, vanish too fast, and are hard for screen-reader users. | [GitHub Primer](https://primer.style/accessibility/toasts/) | Toasts only for small, undoable confirmations. Errors and important results stay on the page as banners or inline messages. |
| A 12-step colour scale where each step has one job (backgrounds, hovers, borders, solid fills, text) keeps a UI consistent. | [Radix Colors](https://www.radix-ui.com/colors/docs/palette-composition/understanding-the-scale) | Every colour in the app comes as a 12-step scale with the same jobs per step. |
| In a colour space where lightness looks even, steps a set distance apart always have enough contrast. | [Stripe](https://stripe.com/en-ch/blog/accessible-color-systems), [Linear](https://linear.app/now/how-we-redesigned-the-linear-ui) | Scales were built in OKLCH with the same lightness curve for every hue, so all hues behave the same. |
| WCAG 2.2 adds rules for tap size (24 px minimum), visible focus and drag alternatives. | [W3C](https://www.w3.org/WAI/standards-guidelines/wcag/new-in-22/) | Controls are at least 32 px tall with 24 px minimum targets; every drag (reordering, upload) has a button or keyboard way too. |
| Lines of 50 to 75 characters are easiest to read. | [Baymard Institute](https://baymard.com/blog/line-length-readability) | The editor column is 720 px wide, about 70 characters at 18 px. |

Two product psychology ideas shape the flows:

- **People remember the peak and the end of an experience.** The peak is the first time a writer hits Publish or Send: it gets a short, joyful moment (a marigold confetti of paper bits, once, skipped with reduced motion) and a clear "what next". Endings of flows (import done, newsletter sent) get a calm summary page, never a dead end.
- **People value what they build.** Onboarding is a short checklist the writer completes (import, pick theme, connect domain, invite first agent). Progress shows as a bar, which also nudges people to finish.

## Design principles

1. **Quiet chrome, loud content.** Greys for the frame; colour only for meaning.
2. **Human in charge.** Agents propose, people approve. Every agent action is visible, reversible where possible and logged.
3. **Fast by feel.** Respond in under 400 ms; never block the editor.
4. **Keyboard first, mouse friendly.** Every action has a keyboard path; power users get shortcuts and a command palette.
5. **Never colour alone.** Icon plus word plus colour, every time.
6. **Your data, visible.** Export and API keys are easy to find, not buried, because ownership is the promise.

## Typography

### Fonts

| Font | Role | Licence | Why |
|---|---|---|---|
| [Inter](https://github.com/rsms/inter) (variable) | All app text: UI, editor, numbers, keys | SIL Open Font License 1.1 | Designed for screens, very clear at 12 to 14 px, has tabular (equal-width) numbers and a slashed zero. Same font as the marketing site body, so it feels like one product. |
| [Mukta](https://fontsource.org/fonts/mukta/about) | Fallback for Hindi, Marathi, Gujarati, Punjabi and Tamil text | SIL Open Font License 1.1 | By Ek Type, Mumbai. Seven weights. Many writers will write in Indian languages, and Inter does not cover these scripts. |

**Why sans only in the app.** The app is a tool. A single sans family keeps it calm and lets size and weight do the work. It also makes the writer's own content stand apart: the post preview and email preview show the publication's own theme fonts (which may be serif), because that is the writer's site, not the app's chrome.

**No monospace.** API keys, IDs and webhook URLs use Inter with the slashed zero (`zero`) and tabular numbers (`tnum`) turned on, in a tinted field with a copy button. Reason: this tells 0 from O without adding a third font, and keeps the sans-only rule.

### Settings

- **Weights:** 400 (normal), 500 (medium, for labels and buttons), 600 (semibold, for headings and numbers). No bold 700 in UI. Reason: three weights give enough contrast; fewer files load faster.
- **Numbers:** `tnum` on in tables, stats, counters, dates and prices, so columns line up and changing numbers do not jiggle.
- **Letter spacing:** minus 1 percent at 20 px and above; 0 for body; no all-caps labels anywhere (see `docs/SCREENS.md`, rule 2).
- **Mobile inputs:** at least 16 px, so iPhones do not zoom in when a field is tapped.
- **Fallback stack:** Inter, Mukta, system-ui, -apple-system, Segoe UI, Roboto, sans-serif. Self-hosted WOFF2 with `font-display: swap`.

### Type scale

The app uses fixed sizes (not fluid) so dense screens stay predictable. 14 px is the base, the common size for data-heavy SaaS tools, because writers will scan long lists of posts and subscribers.

| Token | Size / line height | Weight | Used for |
|---|---|---|---|
| caption | 12 / 16 px | 500 | Badges, timestamps, chart axis labels, kbd hints |
| body-sm | 13 / 20 px | 400 | Table cells, helper text, secondary lines |
| body | 14 / 22 px | 400 | Default UI text, sidebar, menus, buttons (500) |
| body-lg | 16 / 24 px | 400 | Dialog text, empty states, mobile inputs |
| heading-sm | 16 / 24 px | 600 | Card titles, settings group titles |
| heading-md | 20 / 28 px | 600 | Section titles inside a page |
| heading-lg | 24 / 32 px | 600 | Page titles ("Posts", "Subscribers") |
| stat | 28 / 36 px | 600, tnum | Big numbers on stat cards |
| editor-body | 18 / 30 px | 400 | Writing in the editor |
| editor-h2 | 26 / 34 px | 600 | Headings inside a post |
| editor-title | 36 / 44 px | 600 | Post title field |

Reasons: 18 px with 1.65 line height in the editor makes long writing restful; 14 px elsewhere fits more rows on screen. Nothing that carries meaning is smaller than 12 px.

*Picture in the Claude Doc: App type scale in Inter: editor title, editor heading, editor body, stat, page and section headings, body sizes and caption*

## Colour

### How the scales work

Every hue has 12 steps, and each step has one job, the same for every hue ([Radix](https://www.radix-ui.com/colors/docs/palette-composition/understanding-the-scale)):

| Step | Job |
|---|---|
| 1 | App background |
| 2 | Subtle background (sidebar, striped rows) |
| 3 | Element background (input, tag, chip) |
| 4 | Element hover |
| 5 | Element pressed or selected |
| 6 | Subtle borders and dividers |
| 7 | Borders on cards and quiet controls |
| 8 | Borders on form fields and controls (passes 3:1) |
| 9 | Solid fill (buttons, badges) |
| 10 | Solid fill hover |
| 11 | Low-emphasis text, coloured text |
| 12 | High-emphasis text |

The scales were built in OKLCH with one shared lightness curve, so "step 11 on step 2" gives about the same contrast whatever the hue. Reason: designers and developers can pick by job ("subtle border") instead of guessing hex codes, and new hues slot in without breaking contrast.

### Neutral: Stone (warm grey)

| Step | Light | Dark |
|---|---|---|
| 1 | #FCFBF9 | #0F0E0D |
| 2 | #F9F6F3 | #151412 |
| 3 | #F2EEEA | #1E1B18 |
| 4 | #EBE7E1 | #25221D |
| 5 | #E4DFD8 | #2C2823 |
| 6 | #DBD5CE | #36322C |
| 7 | #CDC7BF | #45403A |
| 8 | #948E86 | #6E6860 |
| 9 | #736E67 | #8A857E |
| 10 | #646059 | #9A948D |
| 11 | #635C54 | #C4BCB3 |
| 12 | #201E1A | #F1EDE8 |

Why warm grey: cold blue-greys feel clinical; a hint of warmth (hue 75 in OKLCH, very low colour) ties the app to the paper look of the brand while still reading as neutral.

*Picture in the Claude Doc: Stone warm grey scale, 12 steps with hex values, light and dark*

### Brand: Indigo

| Step | Light | Dark |
|---|---|---|
| 1 | #F7FAFF | #0C0D19 |
| 2 | #EFF5FF | #0F1225 |
| 3 | #E4ECFF | #151739 |
| 4 | #DAE4FF | #1A1C47 |
| 5 | #CFDBFF | #1F2057 |
| 6 | #C4D0FF | #272966 |
| 7 | #B5C1FF | #34387B |
| 8 | #7C86DC | #585FB1 |
| 9 | #4845CA | #5B60D7 |
| 10 | #3D34B9 | #686FE9 |
| 11 | #4C51AD | #A7B4FF |
| 12 | #17193F | #E1EAFF |

Why indigo: blue is linked with competence and trust in marketing research ([Labrecque and Milne, 2012](https://link.springer.com/doi/10.1007/s11747-010-0245-y)), which matters for a tool that holds your list and your keys. The violet lean makes it ours. The marketing site uses a deeper print indigo (#3F37BD) on paper; the app's step 9 (#4845CA) is the same hue tuned to this scale. If you want them identical, swap step 9 to #3F37BD; it passes with white text at 8.42:1.

*Picture in the Claude Doc: Indigo brand scale, 12 steps with hex values, light and dark*

### Status and agent colours

Four more hues, each with the full 12 steps. These are the steps you will use most:

| Colour | Meaning | Tint bg (3) light / dark | Border (8) light / dark | Solid (9) light / dark | Text (11) light / dark |
|---|---|---|---|---|---|
| Teal | Agent: anything an AI agent made, suggests or is doing | #D2F8F5 / #002220 | #4E9F9A / #207773 | #007C77 / #30B4AD | #006D69 / #73D1CA |
| Green | Success, published, sent, healthy | #D9F9DF / #08220F | #62A070 / #3B784B | #11813C / #54B66E | #266E3B / #8AD299 |
| Amber | Warning, needs attention, scheduled soon | #FFEBC6 / #2B1700 | #B78437 / #8E5E00 | #F9AD26 / #F9AD26 | #865000 / #EDB159 |
| Red | Error, failed, destructive actions | #FFDED8 / #350B0A | #D56A64 / #A9433F | #CC272E / #D73337 | #A22E2E / #FF938B |

Why teal for agents: it is clearly different from indigo (the human's actions), from green (success) and from red and amber (problems), so "an agent did this" never reads as "something is wrong" or "done". Teal also feels calm and helpful rather than alarming. Because teal and green can look alike to some colour-blind people, agent items always carry the agent icon and the word "Agent".

Why amber and not marigold for warnings: marigold is the brand's happy highlight; amber is reserved for "look at this". In the app, marigold appears only in celebration moments.

Full 12-step values for teal, green, amber and red are in the design token file; the steps not listed follow the same lightness curve as Stone and Indigo.

*Picture in the Claude Doc: Agent teal, success green, warning amber and danger red: tint, border, solid and text steps with a sample pill each*

### Semantic tokens

Components never use raw scale steps; they use these names, which point to different steps in light and dark.

| Token | Light | Dark | Use |
|---|---|---|---|
| bg-app | #FCFBF9 | #0F0E0D | Main content area |
| bg-sidebar | #F9F6F3 | #151412 | Sidebar, table header, striped rows |
| bg-raised | #FFFFFF | #1E1B18 | Popovers, menus, dialogs, cards that float |
| bg-element | #F2EEEA | #1E1B18 | Inputs (read-only), chips, secondary buttons |
| bg-hover | #EBE7E1 | #25221D | Hover on rows and items |
| bg-selected | #E4ECFF | #151739 | Selected row, current nav item |
| border-subtle | #DBD5CE | #36322C | Dividers, card borders |
| border-control | #948E86 | #6E6860 | Form fields, checkboxes, switches |
| text | #201E1A | #F1EDE8 | Main text |
| text-muted | #635C54 | #C4BCB3 | Secondary text, labels |
| text-placeholder | #736E67 | #8A857E | Placeholders, disabled hints |
| accent | #4845CA | #5B60D7 | Primary button fill, active indicators |
| accent-hover | #3D34B9 | #686FE9 | Primary button hover |
| accent-text | #4C51AD | #A7B4FF | Links, current nav text, selected tab |
| on-accent | #FFFFFF | #FFFFFF | Text on accent fills |
| focus-ring | #4845CA | #A7B4FF | Keyboard focus outline |
| agent, success, warning, danger | see table above | see table above | Status fills, tints, borders and text |

*Picture in the Claude Doc: Semantic tokens shown on a small screen: sidebar, app background, raised card, element, hover row, selected row, borders, text, muted text and accent*

### Contrast checks

WCAG AA needs 4.5:1 for normal text, 3:1 for large text and 3:1 for control edges and icons. All ratios were calculated with the WCAG formula.

| Pair | Light | Dark | Result |
|---|---|---|---|
| text on bg-app | 16.09 | 16.55 | AAA |
| text on bg-sidebar | 15.45 | 15.80 | AAA |
| text on bg-element | 14.42 | 14.71 | AAA |
| text-muted on bg-app | 6.37 | 10.28 | AA (light), AAA (dark) |
| text-muted on bg-sidebar | 6.12 | 9.81 | AA |
| text-muted on bg-element | 5.70 | 9.13 | AA |
| text-muted on pressed (step 5) | 4.97 | 7.80 | AA |
| text-placeholder on bg-app | 4.89 | 5.27 | AA |
| border-control vs bg-app | 3.14 | 3.50 | Passes 3:1 |
| border-control vs bg-sidebar | 3.01 | 3.34 | Passes 3:1 |
| on-accent (white) on accent | 7.05 | 5.12 | AA or better |
| accent-text on bg-app (links) | 6.58 | 9.75 | AA |
| accent-text on bg-selected | 5.75 | 8.75 | AA |
| focus-ring vs bg-app | 6.81 | 9.75 | Passes 3:1 |
| White on agent solid (light); dark text #0F0E0D on agent solid (dark) | 5.06 | 7.58 | AA |
| Agent text on bg-app | 5.99 | 10.75 | AA |
| Agent text on agent tint | 5.45 | 9.36 | AA |
| White on success solid (light); dark text on success solid (dark) | 4.97 | 7.62 | AA |
| Success text on success tint | 5.50 | 9.44 | AA |
| Dark text on warning solid (both themes) | 8.74 | 10.13 | AAA |
| Warning text on warning tint | 5.68 | 9.01 | AA |
| White on danger solid | 5.39 | 4.75 | AA |
| Danger text on danger tint | 5.63 | 8.14 | AA |
| Danger text on bg-app | 6.85 | 9.00 | AA |

Rules that follow from the checks:

- White text never goes on amber, or on teal and green in dark mode; those use dark text #0F0E0D (or #201E1A in light).
- Disabled text (step 8) is 3.14:1 and is allowed only because disabled controls are exempt; never use it for anything people need to read.
- Decorative borders (steps 6 and 7) are below 3:1, so a form field always uses border-control.

## Light and dark themes

- **Three choices:** Light, Dark and System (follows the device). Default is System. Saved per user account, so it follows them to every device.
- **Dark is designed, not flipped.** Backgrounds are a warm near-black (#0F0E0D), never pure black, because pure black behind white text makes letters glow and smear for many readers. Higher layers get lighter (page, then sidebar, then cards, then menus), because in the dark, light shows height better than shadow.
- **Shadows:** soft in light mode; in dark mode shadows are faint and a 1 px border-subtle line does the separating.
- **Accent:** indigo steps are re-tuned for dark so buttons stay readable (white on #5B60D7 is 5.12:1) and links glow softly (#A7B4FF).
- **Images and charts:** chart colours switch to their dark set (below). Writer images are never inverted.
- **Editor in dark mode:** text is #F1EDE8 on #0F0E0D (16.55:1). The preview pane can be set to show the publication's real theme, which may be light, so writers see what readers see.
- **Build:** CSS custom properties with `light-dark()` and a `data-theme` attribute for the manual override ([web.dev](https://web.dev/articles/baseline-in-action-color-theme?hl=en)).

## Layout and spacing

- **App shell:** sidebar 240 px (collapses to a 56 px icon rail, and to a drawer below 1024 px), top bar 52 px, main content with 32 px side padding (16 px on mobile).
- **Content widths:** lists and tables fill up to 1280 px; forms and settings max 720 px; editor column 720 px centred with room for agent notes in the right margin on wide screens.
- **Spacing scale (4 px base):** 2, 4, 8, 12, 16, 20, 24, 32, 40, 48, 64 px. Reason: a strict scale keeps dense screens tidy.
- **Density:** two settings, Comfortable (rows 48 px) and Compact (rows 36 px). Reason: some writers manage thousands of subscribers and want more rows; others want breathing room.
- **Control heights:** 32 px (small), 36 px (default), 40 px (large). Tap area at least 24 px everywhere and 44 px on touch screens.
- **Breakpoints:** 640, 768, 1024, 1280, 1536 px. The app works on phones for checking stats and approving agents; full writing is best on tablet and desktop.

*Picture in the Claude Doc: App layout: 240 px sidebar, 52 px top bar and content area with 32 px padding; collapsed 56 px icon rail beside it*

## Shape and depth

| Token | Value | Used for | Why |
|---|---|---|---|
| radius-sm | 4 px | Badges, checkboxes, tags | Small items look neat with small corners |
| radius-md | 6 px | Buttons, inputs, menu items | Matches the marketing site buttons |
| radius-lg | 8 px | Cards, popovers, tables | Slightly softer for larger surfaces |
| radius-xl | 12 px | Dialogs, drawers | Big panels feel friendlier with bigger corners |
| radius-full | 9999 px | Avatars, pills, switches |  |
| shadow-1 | 0 1px 2px rgb(27 22 17 / 6%) | Cards, inputs on hover | Warm-tinted shadow matches the warm greys |
| shadow-2 | 0 4px 12px rgb(27 22 17 / 10%) | Menus, popovers |  |
| shadow-3 | 0 12px 32px rgb(27 22 17 / 16%) | Dialogs, command palette |  |

The marketing site's hard "letterpress" shadow appears in the app only on the Publish button's hover and in the first-publish celebration, as a small wink to the brand.

*Picture in the Claude Doc: Corner radii 4, 6, 8, 12 px and full, and shadows 1, 2 and 3 on warm surfaces*

## Icons

[Lucide](https://lucide.dev/license.md) icons (ISC licence; a few Feather-derived icons are MIT), 16 px in dense UI and 20 px in navigation, 1.5 px stroke, colour text-muted by default and text when active. The agent icon is Lucide's "sparkles" inside a teal rounded square, used everywhere an agent appears. Reason: one consistent mark makes agent activity easy to spot at a glance.

*Picture in the Claude Doc: Lucide icons at 16 and 20 px in muted and active colours, and the teal agent mark*

## Motion

- **Durations:** 100 ms for hovers and presses, 150 ms for menus and tooltips, 200 ms for dialogs and drawers, 300 ms for page-level changes.
- **Easing:** ease-out entering, ease-in leaving. No bouncing.
- **Purpose only:** motion shows where something came from or went (a menu grows from its button, a drawer slides from its edge, a deleted row collapses).
- **Reduced motion:** all movement becomes a simple fade or no animation.

## Components

Every component below lists its parts, variants, states and the reason for its design. Shared rules: visible focus ring (2 px focus-ring colour with 2 px gap) on every interactive element; disabled controls keep their shape but drop to step 8 text and no shadow; loading states keep the size of the content they replace.

### Shell and navigation

**App shell.** Sidebar left, top bar, content. The sidebar remembers if it was collapsed. Reason: a familiar layout (like Notion, Linear, Ghost admin) means no learning curve.

*Picture in the Claude Doc: App shell: sidebar on the left, top bar with breadcrumbs, search and New post, and a posts table in the content area*

**Sidebar.**

- Top: publication switcher (avatar + name + chevron; opens a menu of publications and "New publication").
- Main items with 20 px icons: Home, Posts, Newsletter, Subscribers, Analytics, Agents, Approvals (with a count badge in teal), Import and export, Settings.
- Bottom: help, theme switch, user menu.
- States: default text-muted; hover bg-hover; current page bg-selected with accent-text and a 2 px accent bar on the left. Collapsed rail shows icons with tooltips.
- Groups can be labelled in 12 px caption text. Reason: nine items fit a quick scan; grouping by job (write, grow, automate, manage) keeps it easy.

*Picture in the Claude Doc: Sidebar with publication switcher, nine items with icons, current Posts item on indigo tint with accent bar, hover on Subscribers, teal Approvals count, and the collapsed icon rail with a tooltip*

**Top bar.** Breadcrumbs on the left; on the right the search button (shows "Ctrl K"), notifications bell, and the page's main action (such as "New post"). Reason: the main action always sits in the same place.

*Picture in the Claude Doc: Top bar: breadcrumbs on the left, search with Ctrl K hint, notifications bell with unread dot and the New post button*

**Breadcrumbs.** text-muted links separated by a chevron, current page in text. Truncates the middle on small screens.

*Picture in the Claude Doc: Breadcrumbs: muted links separated by chevrons, current page in full text colour, and a shortened version with an ellipsis*

**Command palette.** Opens with Ctrl K or Cmd K. A centred dialog (640 px) with a search field, grouped results (Actions, Posts, Subscribers, Settings, Agents) and shortcut hints on the right. Arrow keys move, Enter runs, Escape closes. Reason: power users never leave the keyboard, and it doubles as search.

*Picture in the Claude Doc: Command palette dialog with search field, grouped results for Actions, Posts and Agents, a highlighted row and shortcut hints*

**Tabs.** Underline tabs for sections within a page ("Published / Drafts / Scheduled"): active tab text with a 2 px accent underline; counts in caption badges. Arrow keys move between tabs. Reason: underline tabs are quiet and familiar.

*Picture in the Claude Doc: Underline tabs Published, Drafts and Scheduled with count badges, Published active with a 2 px indigo underline, and a focus ring on Drafts*

**Segmented control.** For 2 to 4 short options that switch a view ("Desktop / Mobile" email preview, "7d / 30d / 90d" charts). Pill track on bg-element, selected segment on bg-raised with shadow-1.

*Picture in the Claude Doc: Segmented controls: Desktop and Mobile, and 7d, 30d, 90d with 30d selected on a raised segment*

**Pagination.** Previous and Next buttons, page numbers, and a rows-per-page select (25, 50, 100). Shows "1 to 50 of 4,210" in tabular numbers.

*Picture in the Claude Doc: Pagination with rows per page select, 1 to 50 of 4,210 in tabular numbers, and Previous, page numbers and Next*

**Stepper.** For multi-step flows like import (Upload, Map fields, Review, Done). Numbered circles joined by a line; done steps show a check, the current step is accent, later steps are muted. Reason: people finish more often when they can see how far they are.

*Picture in the Claude Doc: Stepper for import: Upload done with check, Map fields current in indigo, Review and Done still to come*

### Actions

**Buttons.**

| Variant | Look | Use |
|---|---|---|
| Primary | accent fill, white text | The one main action on a screen (Publish, Send, Save) |
| Secondary | bg-raised, border-subtle, text | Other actions (Preview, Cancel) |
| Ghost | no fill, text-muted; hover bg-hover | Toolbar and table row actions |
| Danger | danger solid, white text | Delete, unsubscribe all, revoke key; only inside confirm dialogs or danger zones |
| Agent | agent tint fill, agent text, agent icon | Start or approve agent work ("Ask Research agent") |
| Link | accent-text, underline on hover | Inline actions in text |

Sizes 32, 36 and 40 px tall; Inter 500 14 px; icon 16 px with 8 px gap. States: hover (one step darker), pressed (one more step, no movement), focus ring, disabled, loading (spinner in place of the icon, width stays the same so the layout does not jump). Reason: one primary per screen keeps decisions quick; keeping the width during loading avoids layout jumps.

*Picture in the Claude Doc: Buttons: primary, secondary, ghost, danger, agent and link; primary states default, hover, pressed, focus, disabled and loading; sizes 32, 36 and 40 px*

**Icon button.** Square 32 or 36 px, ghost style, always with a tooltip and an accessible name. Reason: icons alone are often unclear.

*Picture in the Claude Doc: Icon buttons 32 and 36 px in ghost style, one hovered with its tooltip showing More actions*

**Split button.** Primary action plus a chevron for related options ("Publish" with "Publish and send", "Schedule"). Reason: keeps the common action one click away.

*Picture in the Claude Doc: Split button: Publish with a chevron that opens Publish and send and Schedule*

**Keyboard hint (kbd).** Caption text in a 4 px rounded box with a border-subtle bottom edge, shown in menus and tooltips.

*Picture in the Claude Doc: Keyboard hints Ctrl K, Shift N and Esc in small bordered boxes*

### Form inputs

**Text input.** 36 px tall, radius-md, bg-app (bg-raised in dialogs), 1 px border-control, 12 px side padding. Label above in 13 px 500 text; helper text below in body-sm text-muted. Optional prefix or suffix (such as "https://" or ".altpress.site").

- States: hover (border text-muted), focus (focus ring, border accent), error (danger border, a warning icon and a message below that says how to fix it), success (only when it helps, such as "Domain connected"), disabled, read-only (bg-element, no border change).
- Reason: labels above fields are fastest to scan; error text next to the field tells people what to do.

*Picture in the Claude Doc: Text inputs: default with helper text, hover, focus with ring, error with message, success, disabled, read-only, and one with a domain suffix*

**Textarea.** Same as text input, grows with content up to 10 lines, then scrolls; optional character counter.

*Picture in the Claude Doc: Textarea with three lines of text and a character counter below*

**Search field.** Leading search icon, clear button once text is typed, results update after 150 ms of no typing.

*Picture in the Claude Doc: Search field empty with placeholder, and with text typed and a clear button*

**Secret field and API key display.** For Resend keys and AltPress API keys. Shows the key masked (first 4 and last 4 characters) in Inter with slashed zero on bg-element. Buttons: Reveal (eye icon, asks for password again if the session is older than 15 minutes), Copy (turns into "Copied" with a check for 2 seconds), and Rotate. A new key is shown in full once with a warning banner: "Copy this key now. You will not see it again." Reason: keys are powerful; masking by default and one-time display reduce leaks.

*Picture in the Claude Doc: API key field: masked key with slashed zero, Reveal, Copy and Rotate buttons, plus the one-time warning banner for a new key*

**Number input and counter.** A field with minus and plus buttons on each side, tabular numbers, keyboard arrow keys step by 1 (Shift steps by 10). Used for limits like "Max posts per day for this agent". Reason: buttons help on touch, arrow keys help power users.

*Picture in the Claude Doc: Number input with minus and plus buttons and tabular number 5, labelled Max posts per day for this agent*

**Dropdown (select).** Looks like a text input with a chevron. Opens a menu on bg-raised with shadow-2, items 32 px tall, check mark on the selected one, type-ahead to jump. Long lists (over 10) get a search box at the top. Reason: one look for all choice fields keeps forms calm.

*Picture in the Claude Doc: Dropdown select open: field with chevron and a menu with the selected option checked*

**Combobox.** A searchable dropdown that also allows creating a new value ("Create tag 'Policy'"). Used for tags, authors, segments.

*Picture in the Claude Doc: Combobox for tags: typed Pol with matching tags and a Create tag Policy option*

**Multi-select and chips.** Selected values show as chips inside the field, each with an X; Backspace removes the last. Chips are radius-sm, bg-element, body-sm.

*Picture in the Claude Doc: Multi-select with three chips inside the field, each with an X, and the cursor after them*

**Checkbox.** 16 px box in a 24 px target, radius-sm, border-control; checked: accent fill with white check; indeterminate: accent fill with a dash (used for "select all" in tables).

*Picture in the Claude Doc: Checkboxes: unchecked, checked, indeterminate for select all, focus and disabled, with labels*

**Radio.** 16 px circle, accent dot when selected. Use for 2 to 5 options that should all stay visible.

*Picture in the Claude Doc: Radio group: Send now selected, Schedule and Save as draft not selected*

**Switch.** 32 by 18 px track, for settings that apply at once ("Allow comments"). On: accent track. Always with a text label; never for actions that need a Save button. Reason: switches mean "instant", so they must act instantly.

*Picture in the Claude Doc: Switches with labels: Allow comments on, Show subscriber count off*

**Slider.** For ranges like "Agent creativity" or chart zoom. Track step 6, filled part accent, 16 px thumb with focus ring, value shown in a number field beside it for typing.

*Picture in the Claude Doc: Slider for agent creativity with indigo filled part, thumb with focus ring and a number box showing 0.6*

**Date and time picker.** For scheduling posts and sends. A field that opens a calendar popover with month navigation, today marked by a ring, the chosen day as accent fill; time in a separate field with 15-minute steps and typing allowed. Shows the time zone in caption text (default the writer's zone, such as Asia/Kolkata). Reason: scheduling mistakes come from time zones, so the zone is always visible.

*Picture in the Claude Doc: Date and time picker: field, calendar for December 2026 with today ringed and 15 chosen in indigo, time 07:00 and time zone Asia/Kolkata*

**File upload and dropzone.** Dashed border-control box with an upload icon, "Drop your Substack or WordPress export here, or browse". Drag-over state: accent border and bg-selected. After upload: a file row with name, size, progress bar and remove button. Reason: the browse button is the keyboard and touch alternative to dragging (WCAG 2.2).

*Picture in the Claude Doc: Dropzone with dashed border and upload icon, the drag-over state in indigo, and an uploaded file row with progress*

**Colour picker.** For the publication theme only: a set of preset swatches plus a hex field, and a live contrast check that warns if text on the chosen colour falls below 4.5:1. Reason: helps writers make accessible sites without knowing the rules.

*Picture in the Claude Doc: Theme colour picker: preset swatches, hex field and a live contrast check that warns when text falls below 4.5 to 1*

**Form layout and validation.** One column, labels above, related fields grouped under a heading-sm title, Save button at the bottom (sticky on long settings pages). Validate on blur, not on every keystroke; on submit, move focus to the first error and show a summary banner if there are several. Reason: checking too early annoys people; jumping to the first error saves hunting.

*Picture in the Claude Doc: Settings form: one column, labels above, group heading, error summary banner at the top and a sticky Save bar*

### Showing information

**Avatar.**

- People: circle, 20, 24, 32, 40 or 64 px, image or initials (Inter 600) on a tint chosen from the name so it is stable.
- Agents: rounded square (radius-md) with a teal tint and the agent icon or the agent's own glyph, plus a 2 px teal ring.
- Status dot (online, running) at bottom right with a 2 px bg ring.
- Reason: different shapes for people and agents mean you can tell them apart even in grayscale.

*Picture in the Claude Doc: People avatars as circles in 20, 24, 32, 40 and 64 px with initials, agent avatars as teal rounded squares with a ring, and a green status dot*

**Avatar group.** Up to 4 overlapping avatars with a 2 px bg ring and a "+3" chip; hovering shows names.

*Picture in the Claude Doc: Avatar group of four overlapping avatars with a +3 chip and a hover tooltip listing names*

**Badge and status pill.** Caption text, radius-full, icon plus word. Post and send statuses:

| Status | Colour | Icon |
|---|---|---|
| Draft | Neutral (bg-element, text-muted) | Pencil |
| Agent draft | Agent tint, agent text | Sparkles |
| Needs approval | Warning tint, warning text | Clock |
| Scheduled | Indigo tint, accent-text | Calendar |
| Published | Success tint, success text | Check |
| Sending | Indigo tint, accent-text | Spinner |
| Sent | Success tint, success text | Check |
| Failed or bounced | Danger tint, danger text | Alert triangle |
| Unsubscribed | Neutral | Minus circle |

Reason: one consistent table of statuses means a word always looks the same everywhere.

*Picture in the Claude Doc: Status pills with icon and word: Draft, Agent draft, Needs approval, Scheduled, Published, Sending, Sent, Failed or bounced, Unsubscribed*

**Count badge.** Small number pill on nav items (Approvals 3). Teal for agent approvals, danger only for failures.

*Picture in the Claude Doc: Count badges on sidebar items: teal 3 on Approvals and red 1 on Newsletter for a failed send*

**Tag.** radius-sm, bg-element, body-sm; removable tags have an X. Tags never use status colours, so they are not mistaken for status.

*Picture in the Claude Doc: Tags in neutral grey: Politics, Cities, Water, and removable tags with an X*

**Card.** bg-app or bg-raised, 1 px border-subtle, radius-lg, 16 or 24 px padding; optional header with title and action. Clickable cards gain shadow-1 and border-control on hover.

*Picture in the Claude Doc: Cards: a plain card with header and action, and a clickable card on hover with stronger border and shadow*

**Stat card (counter).** Label (body-sm text-muted), big number (stat, 28 px, tabular), change against the previous period with an arrow icon and the word "up" or "down" plus the percentage, and an optional 40 px sparkline. Positive change uses success text only when "up" is good (subscribers), and neutral text when direction is not good or bad (posts). Reason: colour should mean good or bad, not just up or down.

*Picture in the Claude Doc: Stat cards: Subscribers 4,210 up 4.2 percent in green with a sparkline, and Posts 12 shown in neutral*

**Data table.** The workhorse for posts and subscribers.

- Sticky header on bg-sidebar with sortable columns (arrow icon shows direction).
- Rows 48 px (comfortable) or 36 px (compact), hover bg-hover, selected bg-selected with a checkbox column.
- Bulk action bar appears above the table when rows are selected ("3 selected: Add tag, Export, Delete").
- Filters as chips in a row above the table ("Status: Active", "Source: Import"), plus a search field and a column picker.
- Numbers right-aligned in tabular figures; text left-aligned.
- Empty, loading (skeleton rows) and error states.
- Row actions in a ghost "..." menu at the end of the row; the full row is clickable to open the item.
- Reason: these patterns are familiar from Gmail and Stripe, so people know how to use them.

*Picture in the Claude Doc: Subscriber data table: filter chips, search and column picker, bulk action bar for 2 selected, sticky header with sort arrow, selected and hover rows, right-aligned numbers and row menus*

**List.** Simpler than a table, for activity and settings: 40 px rows with icon, title, meta and trailing action.

*Picture in the Claude Doc: Simple list of activity rows with icon, title, meta text and a trailing action*

**Description list.** Key and value pairs ("Plan: Self-hosted", "Region: Mumbai") in two columns, keys text-muted.

*Picture in the Claude Doc: Description list of key and value pairs: Plan, Region, Sending domain, Storage used*

**Empty state.** Centred in the content area: a small line illustration in ink style (as on the marketing site), a 16 px title, one sentence, and one primary button ("Write your first post"). Reason: empty screens are a chance to teach the next step, not a dead end.

*Picture in the Claude Doc: Empty state: small line drawing of a page, title No posts yet, one sentence and a Write your first post button*

**Skeleton loader.** Blocks in step 3 with a gentle shimmer (none with reduced motion), shaped like the real content. Shown after 300 ms only, so fast loads never flash. Reason: keeps the page from jumping and feels faster than a spinner.

*Picture in the Claude Doc: Skeleton loader rows shaped like the posts table, with a soft shimmer band*

**Divider.** 1 px border-subtle line, horizontal or vertical; optional centred label.

*Picture in the Claude Doc: Horizontal divider, divider with the centred label or, and a vertical divider between toolbar buttons*

**Tooltip.** Dark chip (#201E1A light theme, #F1EDE8 with dark text in dark theme), body-sm, radius-md, max 240 px wide, appears after 400 ms on hover and at once on focus, stays while hovered. Only for extra info, never required info.

*Picture in the Claude Doc: Tooltip: dark chip in light theme and light chip in dark theme above an icon button, reading Copy link*

**Popover and hover card.** bg-raised, shadow-2, radius-lg, for small forms ("Add link") and previews (subscriber profile on hover). Closes on Escape and click outside; returns focus to the trigger.

*Picture in the Claude Doc: Popover with a small Add link form, and a hover card showing a subscriber profile*

**Dropdown menu.** bg-raised, shadow-2, 4 px padding, 32 px items with optional icon, shortcut hint and submenus; destructive items at the bottom in danger text after a divider. Reason: dangerous actions far from common ones prevent slips.

*Picture in the Claude Doc: Dropdown menu with icons, shortcut hints and a submenu arrow, and Delete post in red at the bottom after a divider*

**Context menu.** The same menu on right-click for table rows and editor blocks, always with the same items as the "..." button so nothing is hidden behind right-click only.

*Picture in the Claude Doc: Right-click context menu on a table row showing the same items as the row menu*

### Feedback

**Inline alert (banner).** Four kinds: info (indigo), success (green), warning (amber), danger (red). Tint background, 1 px border in step 7, a 20 px icon, a 600 title, a body sentence and optional actions. Can sit at the top of a page or inside a card. Dismissible unless the problem is still active. Reason: banners stay until handled, so nobody misses important news.

*Picture in the Claude Doc: Inline alerts in info, success, warning and danger, each with a tinted background, border, icon, bold title and one sentence; the warning has actions and the info one has a close button*

**Toast.** Bottom-right, bg-raised (or #201E1A in light theme for strong contrast), shadow-2, radius-lg, max 3 stacked. Only for quick confirmations of actions the user just did ("Post saved", "Tag added"), ideally with Undo. Stays 5 seconds, pauses on hover and focus, closes with Escape or X, announced politely to screen readers. Never for errors, never for agent results. Reason: GitHub's Primer research shows toasts fail for important info, so anything important goes inline ([Primer](https://primer.style/accessibility/toasts/)).

*Picture in the Claude Doc: Two stacked toasts at the bottom right: Post saved with an Undo button and a close X, and Tag added*

**Progress bar.** 6 px track in step 5, accent fill, with a label and percentage ("Importing 1,240 of 3,000 subscribers"). Indeterminate version slides gently. Used for imports, exports and sends.

*Picture in the Claude Doc: Progress bars: Importing 1,240 of 3,000 subscribers at 41 percent, and an indeterminate bar for Preparing your export*

**Spinner.** 16 or 20 px ring in accent, only inside buttons or small areas. Whole pages use skeletons instead.

*Picture in the Claude Doc: Spinners at 16 and 20 px in the accent colour, and a spinner inside a Sending button*

**Modal dialog.** Centred, 480 px (small), 640 px (medium) or 880 px (large), radius-xl, shadow-3, overlay #0F0E0D at 50 percent. Title, body, footer with buttons on the right (primary last). Focus is trapped, Escape closes, focus returns to the opener. Reason: standard dialog behaviour is what screen readers expect.

*Picture in the Claude Doc: Modal dialog over a dimmed page: title Schedule post, short body, date and time fields, and Cancel and Schedule buttons on the right*

**Confirm dialog for destructive actions.** Danger icon, a title that names the thing ("Delete 'My first post'?"), what will happen in plain words, and a danger button that repeats the action ("Delete post"). For big actions (delete publication, delete all subscribers), the user types the name to confirm. Offer export first where it makes sense. Reason: naming the item and the result prevents mistakes; typing the name stops autopilot clicks.

*Picture in the Claude Doc: Two confirm dialogs: Delete My first post with a red Delete post button, and Delete publication where the user types the name The Weekly to confirm, with an Export first link*

**Drawer (side sheet).** Slides from the right, 480 or 640 px, for details without leaving the list (subscriber profile, agent run details). Same focus rules as dialogs.

*Picture in the Claude Doc: Drawer sliding in from the right over the subscribers list, showing a subscriber profile with a close button, details and activity*

**Notification centre.** Bell in the top bar with an unread dot; opens a popover list grouped by Today and Earlier: agent approvals waiting, sends finished, imports done, failures. Each item links to its page. Reason: long tasks finish while the writer is elsewhere; this is where they catch up.

*Picture in the Claude Doc: Notification centre: bell in the top bar with an unread dot, and a popover grouped by Today and Earlier with approvals, sends, imports and a failure*

**Onboarding checklist.** A card on Home with 5 steps (Import, Pick a theme, Connect your domain, Connect Resend, Meet your agents), a progress bar and check marks; can be dismissed after completion.

*Picture in the Claude Doc: Onboarding checklist card on Home: Get set up, 2 of 5 done with a progress bar, and five steps with check marks for the finished ones*

### Data graphs

Charts are for subscribers over time, opens and clicks per send, traffic sources and agent usage.

**Chart colours** (fixed order, never cycled; checked with a palette validator for colour-blind separation and lightness, results below):

| Order | Name | Light | Dark |
|---|---|---|---|
| 1 | Indigo | #4E4ECC | #7B85F2 |
| 2 | Clay | #A34A3D | #C86556 |
| 3 | Teal | #00958F | #2BB1AA |
| 4 | Amber | #DD881B | #D28A21 |
| 5 | Plum | #B24393 | #D066B1 |
| 6 | Green | #4A9C36 | #65B153 |

Validator results: light set passes lightness, colour strength and colour-blind separation (closest pair 11.8 on the colour-difference scale, target 8 or more); amber is 2.67:1 against the background, so amber series always get direct labels. Dark set passes every check (closest pair 11.5) and all colours are at least 3:1 against #0F0E0D. A seventh series is never a new colour: extra series group into "Other" in grey.

**Chart rules:**

- One y-axis only. Two measures with different scales get two charts.
- Line charts: 2 px lines, 8 px points only on hover, a crosshair and tooltip on hover with all values at that date.
- Bar charts: bars with 4 px rounded ends at the top, 2 px gap between bars, baseline at zero.
- Area charts only for a single total, with a 12 percent fill under the line.
- Sparklines: 40 px tall, single colour, no axis, last point marked.
- No pie or donut charts for more than three parts; use a sorted bar chart, which is easier to compare.
- Gridlines in border-subtle, axis labels in caption text-muted, values in tabular figures.
- Direct labels at line ends for up to four series; legend above the chart when there are two or more.
- Every chart has a "View as table" toggle and a text summary for screen readers ("Subscribers grew from 1,200 to 1,560 in 30 days").
- Range picker (segmented control: 7d, 30d, 90d, 12m, Custom) sits in one row above all charts on the page and changes them all together.
- Status colours (success, warning, danger) are never used as series colours.
- Reason: these rules keep charts honest and readable for everyone, including colour-blind and screen-reader users.

*Picture in the Claude Doc: Chart colours in fixed order (indigo, clay, teal, amber, plum, green), a range picker, a legend, a line chart of subscribers by source with direct labels at the line ends and a hover tooltip, a bar chart with rounded tops, and a View as table link*

### Writing and publishing

**Editor canvas.** 720 px column, editor-title field (36 px, placeholder "Title"), subtitle field (20 px text-muted), body in editor-body (18 / 30 px). Blocks: paragraph, headings (2 and 3), quote, list, image, embed, divider, callout, button, paywall line and footnote. Autosaves every few seconds with a quiet "Saved" in the top bar. Reason: a distraction-free column keeps focus on writing; autosave removes fear of losing work.

*Picture in the Claude Doc: Editor canvas: top bar with a quiet Saved note and Publish button, a centred writing column with a big Title, a muted subtitle, body text and a quote block*

**Floating format bar.** Appears above selected text: bold, italic, link, heading, quote, "Ask agent" (agent style). bg-raised, shadow-2, 32 px buttons.

*Picture in the Claude Doc: Floating format bar above selected text with Bold, Italic, Link, Heading, Quote and a teal Ask agent button*

**Slash menu.** Typing "/" opens a searchable block menu with icons and short descriptions; agent actions are grouped under "Agents" with the agent icon.

*Picture in the Claude Doc: Slash menu opened by typing slash i m, with block options Image, Callout and Embed, and an Agents group with Find sources and Write a summary in teal*

**Word and character counter.** In the editor footer: words, reading time and, for social posts, characters left (turns warning colour at 90 percent and danger past the limit, with text saying how many over). Tabular numbers.

*Picture in the Claude Doc: Editor footer counters: 1,240 words and 6 min read; social post counter at 252 of 280 in amber with words left; and 12 over the limit in red*

**Publish panel.** Opens from the Publish button as a right drawer: choose web, email or both; audience segment; send now or schedule (date and time picker with time zone); email subject and preview text with character counts; a final summary ("Goes to 4,210 subscribers on 15 Dec at 7:00 AM IST") and the primary button that repeats the action ("Publish and send to 4,210"). Reason: sending email cannot be undone, so the last screen says exactly what will happen.

*Picture in the Claude Doc: Publish panel drawer: Web, Email or Both with Both selected, audience All subscribers 4,210, Schedule chosen with date, time and time zone, subject and preview text with character counts, the summary Goes to 4,210 subscribers on 15 Dec at 7:00 AM IST, and the button Publish and send to 4,210*

**Email preview.** Segmented control for Desktop and Mobile and Light and Dark email clients, a "Send test to me" button, and a list of warnings (missing alt text, very large images, broken links).

*Picture in the Claude Doc: Email preview: Desktop and Mobile switch, Light and Dark switch, Send test to me button, a phone-sized preview of the email, and warnings for missing alt text, a large image and a broken link*

**SEO and social preview card.** Shows how the post looks in Google results and as a shared link, with editable title, description and image.

*Picture in the Claude Doc: SEO and social preview: how the post looks as a Google result and as a shared link card, each with an Edit link*

**Import flow.** Stepper: upload file, map fields (two columns: "From Substack" and "In AltPress" with dropdowns), review sample rows, import with progress, done summary with counts of imported, skipped and failed, plus a downloadable list of problems. Reason: imports are scary; showing a sample before committing builds trust.

*Picture in the Claude Doc: Import flow on the Map fields step: a stepper with Upload done, columns From Substack and In AltPress with dropdowns for each field, one column set to Skip, and Back and Review sample buttons*

**Export.** A simple page: "Download everything" (posts, images, subscribers, settings as a zip), with the last export date and size. Reason: ownership is the promise, so export is one click.

*Picture in the Claude Doc: Export card: Download everything, a sentence on what is inside the zip, the Download everything button and the last export date and size*

### Agents

These components carry the product's most important promise: agents help, people decide.

**Agent card.** On the Agents page: agent avatar, name ("Research agent"), one-line job, status pill (Active, Paused, Needs setup), last run time, runs this month, and a switch to pause. Opens to settings and history.

*Picture in the Claude Doc: Agent cards: Research agent, Active, last run 2 hours ago, 18 runs this month, with its pause switch on; and Newsletter agent with Needs setup and a Set up button*

**Agent content marker.** Any text an agent wrote in the editor gets a 2 px teal bar in the left margin and a small "Agent draft" label on hover, until a human edits or accepts it. Reason: readers and writers should always know what a person wrote.

*Picture in the Claude Doc: Agent content marker: a teal bar in the left margin beside a paragraph the agent wrote, with a small Agent draft label on hover, between paragraphs a person wrote*

**Approval card.** The core screen for human approval. Shows: agent avatar and name, what it wants to do in one sentence ("Send this newsletter draft to you for review", "Publish 3 social posts"), the content itself, a diff view for edits (added text with a green tint and a plus sign, removed text with a red tint, strikethrough and a minus sign, so it works without colour), sources the agent used as links, the cost if any, and three buttons: Approve (primary), Edit first (secondary), Reject (ghost, asks for an optional reason that the agent learns from). Reason: showing the exact change, the sources and the cost lets a person decide in seconds and trust the result.

*Picture in the Claude Doc: Approval card: Newsletter agent wants to send a newsletter draft for review; content with a diff where added text has a green tint and plus sign and removed text has a red tint, strikethrough and minus sign; sources as links; cost; and Approve, Edit first and Reject buttons*

**Agent run timeline (activity log).** A vertical timeline of every agent step: started, searched, read sources, drafted, waiting for approval, approved by [name], published. Each step has a time, an icon and expandable details. Filter by agent and date. Reason: a full, readable log is what makes automation trustworthy and debuggable.

*Picture in the Claude Doc: Agent run timeline with filters for agent and date, and steps with time and icon: started, searched, read 6 sources (expanded), drafted, waiting for approval, approved by you, published*

**Agent permissions.** A checklist of scopes when adding or editing an agent: read posts, write drafts, read subscribers, send emails (always needs approval), publish (always needs approval), spend limit per month (number input). Risky scopes have a warning icon and a short explanation. Reason: people only trust what they can limit.

*Picture in the Claude Doc: Agent permissions checklist: read posts, write drafts, read subscribers, send emails and publish with warning icons saying they always need your approval, and a monthly spend limit field*

**Usage meter.** Progress bar showing AI usage this month against the limit ("6,200 of 10,000 neurons today" for Workers AI, or money spent), turning amber at 80 percent and red at 100 percent, with words saying what happens next ("Agents pause at the limit").

*Picture in the Claude Doc: Usage meters: 6,200 of 10,000 neurons today in indigo, 8,400 in amber at 84 percent, and 10,000 in red with the words Agents are paused until tomorrow*

### Settings

**Settings layout.** Left sub-navigation (General, Publication, Domain, Email and Resend, Members, Agents, API keys, Billing if hosted, Danger zone) and a 720 px form column. Each group saves with its own button, or instantly for switches.

*Picture in the Claude Doc: Settings layout: left sub navigation with General selected and Danger zone at the bottom, and a form column with publication name, description, language, a comments switch and a Save changes button*

**API key row.** Key name, masked key, scopes as tags, created and last used dates, and actions (Copy, Rotate, Revoke). Revoke opens a confirm dialog.

*Picture in the Claude Doc: API key row: Zapier key with a masked value, scope tags, created and last used dates, and Copy, Rotate and Revoke actions*

**Danger zone.** A card with a danger-tint border at the bottom of settings: Export everything, Transfer publication, Delete publication. Each with a plain-words explanation and a confirm dialog that asks to type the name. Reason: keeping all irreversible actions in one clearly marked place prevents accidents.

*Picture in the Claude Doc: Danger zone card with a red border: Export everything, Transfer publication and Delete publication, each with a plain explanation and a button*

## Accessibility checklist

- All text pairs meet WCAG AA (4.5:1), body text meets AAA; control borders and icons meet 3:1.
- Focus always visible, never hidden behind the sticky top bar or toasts (WCAG 2.2, 2.4.11).
- Every action works with the keyboard; common actions have shortcuts listed in the command palette.
- Targets at least 24 by 24 px (44 on touch); controls at least 32 px tall.
- Every drag (reorder blocks, upload) has a click or keyboard alternative (WCAG 2.2, 2.5.7).
- Sign-in works with password managers and paste, and offers a magic link (WCAG 2.2, 3.3.8).
- Status is never colour alone; charts have tables and summaries.
- Live regions announce saves, sends and agent results politely.
- Works at 200 percent zoom and on 320 px screens.
- Reduced motion respected everywhere.

## Design tokens

The values of the admin panel live in two files, and nothing else may invent a colour, a text size or a shadow:

- `docs/design-tokens.json`: every value, light and dark (the source of truth).
- `packages/dashboard/src/tokens.css`: the same values for Tailwind, written once each with `light-dark()`.

When to use which part is in `docs/UI_RULES.md`. A unit test (`packages/dashboard/src/look.test.ts`) reads every screen file and fails, with the file and line, on a typed-in text size or colour, a local style constant, a window height, a colour class that `tokens.css` does not define, or a routed page without `Page`. A test (`tests/e2e/tokens.spec.ts`) checks that the page shows every colour of the JSON file, in light, in dark and in "system".

## Open questions

- Should the app's indigo step 9 match the marketing indigo (#3F37BD) exactly?
- Should agents get their own names and glyphs (for example a quill for the Newsletter agent), or share one icon?
- Which chart library to use; the rules above work with any SVG-based one.
- Whether the first-publish celebration should be on by default.

## Sources

- [Laws of UX: Doherty threshold and related laws](https://lawsofux.com/aesthetic-usability-effect/)
- [Nielsen Norman Group: The aesthetic-usability effect](https://www.nngroup.com/articles/aesthetic-usability-effect/)
- [Nielsen Norman Group: Dark mode vs light mode](https://www.nngroup.com/articles/dark-mode/)
- [Labrecque and Milne, Exciting red and competent blue (2012)](https://link.springer.com/doi/10.1007/s11747-010-0245-y)
- [Colour Blind Awareness](https://www.colourblindawareness.org/colour-blindness/)
- [GitHub Primer: Accessible toasts](https://primer.style/accessibility/toasts/)
- [Radix Colors: Understanding the scale](https://www.radix-ui.com/colors/docs/palette-composition/understanding-the-scale)
- [Stripe: Designing accessible color systems](https://stripe.com/en-ch/blog/accessible-color-systems)
- [Linear: How we redesigned the Linear UI](https://linear.app/now/how-we-redesigned-the-linear-ui)
- [W3C: What's new in WCAG 2.2](https://www.w3.org/WAI/standards-guidelines/wcag/new-in-22/)
- [Baymard Institute: line length](https://baymard.com/blog/line-length-readability)
- [web.dev: Color themes with Baseline CSS](https://web.dev/articles/baseline-in-action-color-theme?hl=en)
- [Inter on GitHub](https://github.com/rsms/inter) · [Mukta on Fontsource](https://fontsource.org/fonts/mukta/about) · [Lucide licence](https://lucide.dev/license.md)

