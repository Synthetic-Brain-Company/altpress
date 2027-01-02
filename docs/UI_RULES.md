# AltPress admin panel: component rules

Version 1.0, 2 January 2027. Goes with `tokens.json` and `tokens.css` in this folder.
These rules are short on purpose. If a screen breaks one, the screen is wrong, not the rule.
Every part named here lives once, in the shared parts package (`packages/ui`), and screens only use it.

## 1. The frame

- Sidebar 240 px on the left, top bar 52 px, page area on the right. Below 1024 px the sidebar is hidden and the bottom bar shows.
- Only the page area scrolls. The sidebar and the top bar never move.
- The page area is the "frame" for anything lifted out of the flow (it is `position: relative`), and the outer frame never grows past the screen (`overflow: hidden`).
- Nothing inside a page uses `100vh` or `100dvh`. A part that must fill the height uses the page area's height.

## 2. Every page

- Every screen is wrapped in `Page`. It gives 32 px side space (16 px on a phone), 24 px at the top and bottom, and one width:
  - `wide` (up to 1280 px): lists and tables (Posts, Subscribers, Newsletter, Trash, Activity log, Approvals, Media).
  - `form` (720 px): forms and single-item pages (Import and export, List health, Post report, agent pages, every Settings section).
  - `full`: the editor and the email preview, which set their own columns.
- Every screen starts with `PageHeader`:
  - Title: `heading-lg` (24 px, 600), once per page. Never a second 24 px title on the same screen.
  - Optional back link above the title (for example "← Agents"), `body-sm`, accent text.
  - Optional one-line description under the title: `body-sm`, muted, max 72 characters per line.
  - Buttons on the right, top-aligned with the title. At most one primary button.
  - 24 px below the header before the first content.
- Sections inside a page: `SectionHeader` with a `heading-md` (20 px) title or, inside a card, a `heading-sm` (16 px) title. 32 px between sections.

## 3. Tabs and menus

- **Underline tabs** (`Tabs`) switch between views of the same list or item inside one page: Posts (All, Drafts, Scheduled, Published), Subscribers (status), the editor's side panel (Post, Research, SEO), Analytics later. Active tab: text colour plus a 2 px accent line. A count sits in a caption badge. Arrow keys move, and the tabs have tab roles.
- **Left menu** (`SideNav`) is used in one place only: Settings. It lists the Settings sections. The page title "Settings" sits across the top, above both columns. Each section then shows its own `heading-md` title, not a second page title.
- **Segmented control** (`Segmented`) is for 2 to 4 short options that change how something is shown, not what is shown: Desktop and Mobile in the email preview, 7d, 30d, 90d on charts.
- Never use underline tabs for page navigation between different screens, and never a left menu outside Settings.
- Sections that are not built yet are not shown.

## 4. Buttons

- One `Button` part with five kinds and three sizes. No screen writes its own button style.

| Kind | Look | When |
|---|---|---|
| primary | accent fill, white text | the one main action on the screen |
| secondary | raised background, subtle border | every other action |
| ghost | no fill, muted text, hover background | toolbars, table rows, quiet actions |
| danger | danger fill, white text | only inside a confirm step or the danger zone |
| agent | agent tint fill, agent text, sparkles icon | start or approve agent work |

- Sizes: `sm` 32 px (top bar, toolbars, table rows, cards), `md` 36 px (forms, page header, dialogs), `lg` 40 px (the final send or publish button, sign in).
- A button next to a field is the same height as the field (36 px).
- Text 14 px, weight 500. Icon 16 px, 8 px gap.
- Off (disabled): 50 percent, no hover. Busy: spinner in place of the icon, width stays the same.
- Links inside sentences are links, not buttons: accent text, underline on hover.
- `IconButton`: square, 32 or 36 px, ghost, always with a tooltip and a spoken name.

## 5. Fields and forms

- `Field` wraps every input: label above (13 px, 500), the control, then help text (13 px, muted) or an error (13 px, danger text, with an icon). 8 px between label and control, 6 px to the help text.
- Inputs, selects and text areas are 36 px tall (text areas grow), 12 px inside padding left and right, 6 px corners, control border, raised background inside cards.
- On a phone, input text is 16 px, so phones do not zoom in.
- Forms are one column, max 720 px. Two short fields (for example "From name" and "From address") may sit side by side above 768 px.
- 20 px between fields. Each form group (usually a card) has its own Save button, bottom right, size `md`. Switches save at once.
- On/off settings use `Switch`, with a title and a one-line reason next to it. Checkboxes are for picking items in a list or agreeing to one thing.

## 6. Cards

- `Card`: raised background, 1 px subtle border, 8 px corners, no shadow. 16 px inside space, or 24 px (`size="lg"`) for a large card that holds a form.
- A card you can click: shadow-1 and control-colour border on hover, and the whole card is the click target.
- Optional `CardHeader`: title `heading-sm` (16 px) on the left, one small action (link or `sm` button) on the right, 12 px below it. Optional one-line muted note under the title.
- A list inside a card runs edge to edge with dividers. Its rows keep the card's 16 px side space (the card uses `padding="none"` and the rows add 16 px).
- Agent cards add a 4 px agent-colour bar on the left. Nothing else changes.
- Cards in a grid: 16 px gap. Stat cards: label `body-sm` muted, number `stat` (28 px), note `caption`.
- Never a card inside a card.

## 7. Tables and lists

- Every list of items (posts, subscribers, issues, trash, keys, activity) is a `DataTable`:
  - An outlined box: 1 px subtle border, 8 px corners, raised background.
  - Header row on the sidebar background, `caption` text, muted, sticky when the page scrolls.
  - Rows 48 px tall, 16 px side space in the first and last cell, 12 px between cells, subtle divider between rows, hover background, the whole row opens the item.
  - Numbers right-aligned in equal-width figures; text left-aligned; long text cut with "…".
  - Row actions in one ghost "…" menu at the row's end.
  - Tick boxes in the first column only where a bulk action exists.
  - Under the table: "1 to 50 of 4,210" on the left, Previous and Next on the right.
  - On a phone the box scrolls sideways inside itself, never the page.
- Short lists (settings rows, activity on Home) use `List`: 40 px rows, icon, title, muted meta, action on the right.
- Key and value pairs use `DescriptionList`: keys muted on the left, values on the right.

## 8. Status, tags and counts

- `StatusPill`: caption text, full round corners, icon plus word, never colour alone. The colour comes from the one status table in DESIGN.md (Draft neutral, Agent draft teal, Needs approval amber, Scheduled indigo, Published and Sent green, Failed red).
- `Tag`: 4 px corners, element background, `body-sm`, never a status colour.
- `CountBadge`: small pill in nav and tabs. Teal for approvals, danger only for failures.

## 9. Empty, loading and error states

- `EmptyState`: centred in the page area, 96 px from the top. A small line drawing (or a 40 px icon in an element-colour circle until drawings exist), a 16 px title, one sentence (`body`, muted, max 48 characters per line), and one primary button that starts the next step.
- Loading: skeleton rows shaped like the real content, shown only after 300 ms. No "Loading…" sentences on their own.
- Errors on a page: `Alert` of kind danger at the top of the content, with what went wrong and what to do, and a "Try again" button.
- Errors on a field: under the field (see 5).

## 10. Alerts, banners and notes

- `Alert` has four kinds: info (indigo), success (green), warning (amber), danger (red). Tint background, 1 px border, 20 px icon, a 600 title, one sentence, optional actions on the right. 12 px to 16 px inside space.
- The agent promise banner ("Agents never publish, send or delete on their own") is an `Alert` in agent teal.
- Small inline notes (for example "Stored encrypted") are `body-sm`, muted, with a 14 px icon.

## 11. Drawers and dialogs

- `Drawer`: slides in from the right, 384 px wide (full width on a phone), raised background, subtle left border, shadow-3, scrim behind. Header 56 px with the title (`heading-sm`) and a close button; body with 20 px inside space; footer with the buttons, primary on the right. Escape and the close button close it; focus returns to what opened it.
- The editor's side panel uses the same `Drawer` frame, pinned rather than floating.
- `Dialog`: centred, 480 px wide, 12 px corners, shadow-3. Used for confirm steps. A delete that cannot be undone asks the person to type the name.

## 12. Spacing rhythm

- Use only these steps: 2, 4, 8, 12, 16, 20, 24, 32, 40, 48, 64 px.
- Inside a control: 8 to 12 px. Between related items: 8 px. Between fields: 20 px. Between cards: 16 px. Between sections: 32 px.

## 13. Words

- Sentence case everywhere. No all-caps labels.
- Buttons say what will happen ("Schedule for 4,210 readers").

## 14. Banned in screen files (the look test fails on these)

- A typed-in text size, such as `text-[13px]`. Use the type scale.
- A typed-in colour, such as `bg-[#f4f4f6]`, `bg-white`, `text-black`, `border-black`. Use the colour names. One exception: the theme pictures on Site design, which show the reader's theme and get their colours from the theme packages.
- A local button, field or card style constant (`const BUTTON = "..."`, `const FIELD = "..."`, `const CARD = "..."`). Use the shared parts.
- A page without `Page` and `PageHeader`.
- `100vh`, `h-screen` or `h-dvh` inside the page area.
- A colour name that is not in `tokens.css`.
