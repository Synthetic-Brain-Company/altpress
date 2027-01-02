# Shared parts of the admin panel

The parts live once, in `packages/ui`. Screens in `packages/dashboard` import them from `@altpress/ui` and never write their own button, field, card or heading style. The rules for when to use which part are in `docs/UI_RULES.md`. The values (colours, sizes, shadows) are in `docs/design-tokens.json` and `packages/dashboard/src/tokens.css`.

Every part is tested in `packages/ui/src/parts.test.ts`. The dashboard scans the parts for class names (`@source "../../ui/src"` in `styles.css`).

| Part | What it is | Main props |
|---|---|---|
| `Page` | Wraps every screen: side space 32 px (16 px on a phone), top and bottom 24 px, one width | `width`: `wide` (1280), `form` (720), `full` |
| `PageHeader` | The one 24 px title, with a back link, a line of help, a status line and buttons | `title`, `back`, `description`, `meta`, `actions` |
| `SectionHeader` | A 20 px title for a part of a page, or 16 px inside a card | `id`, `title`, `description`, `actions`, `inCard` |
| `Button` | Five kinds, three sizes (32, 36, 40 px) | `kind`: primary, secondary, ghost, danger, agent. `size`, `icon`, `busy`, `block` (full width). `buttonClass({ kind, size })` gives a link the same look |
| `IconButton` | A square ghost button. Always has a spoken name and a tooltip | `label`, `icon`, `size` |
| `Field` | Label, control, then help text or an error | `label`, `htmlFor`, `help`, `error` |
| `Input`, `Select`, `Textarea` | 36 px controls with 16 px text on a phone. A control that is off is faded with `not-enabled:`, so its class string never holds the word "disabled" | the usual element props |
| `FileButton` | A button that opens the file picker. The real input is hidden, the label is drawn as a small secondary button with an upload icon | `id`, `accept`, `onFile` |
| `Kbd` | A key name such as "A" or "Ctrl K" | `onAccent` for use inside a main button |
| `SearchInput` | A search box with a magnifying glass | `aria-label`, `placeholder`, `value`, `onChange` |
| `Switch` | An on and off setting that saves at once | `checked`, `onChange`, `label` |
| `Checkbox` | For picking items in a list | the usual input props |
| `Card`, `CardHeader` | A raised box with a border, no shadow | `size`, `padding`, `agent`, `interactive`. `CardHeader`: `title`, `note`, `action`, `id`, `as` |
| `Tabs` | Underline tabs for views of the same list. Arrow keys move | `label`, `tabs` (with `count`), `value`, `onChange`, `idPrefix`, `controls` |
| `SideNav` | The menu of Settings: a column from 1024 px, a row that scrolls sideways below | `label`, `items`, `value`, `onChange` |
| `Segmented` | Two to four options that change how something is shown | `label`, `options`, `value`, `onChange` |
| `DataTable` | An outlined box with a shaded header row and 48 px rows. Long text is cut with an ellipsis. The box scrolls sideways on a phone and can be focused with Tab | `label`, `columns`, `rows`, `rowKey`. A column has `width`, `align`, `headerHidden` and `wrap` |
| `Pager` | Under a table: "1 to 10 of 42" with Previous and Next | `summary`, `canPrevious`, `canNext`, `onPrevious`, `onNext` |
| `List` | Short list with 40 px rows | `items` |
| `DescriptionList` | Key and value pairs | `items` |
| `StatusPill` | Icon and word, from the one status table in DESIGN.md | `status` |
| `Pill` | The icon and word behind every status, for statuses that are not in the table (reader and email statuses) | `tone`, `icon`, `children` |
| `Tag`, `CountBadge` | A label (never a status colour), and a small number | `kind` for the badge |
| `Alert`, `InlineError` | A note (info, success, warning, danger, agent) and a short error | `kind`, `title`, `actions`, `role` |
| `EmptyState` | What is missing, and the one next step | `icon`, `title`, `action` |
| `Skeleton` | Rows shaped like the content, shown after 300 ms | `rows`, `delayMs` |
| `Drawer`, `Dialog` | A side panel (384 px) and a centred box (480 px). Both keep the Tab key inside | `open`, `title`, `onClose`, `footer`; Drawer also `side`, `closeLabel`, `flush`, `pinned`, `header` |
| `RowMenu` | The "..." menu at the end of a table row (moved from the dashboard) | `label` |

## Known gaps (on purpose)

- **Spacing.** The app's root font is 14 px, so one Tailwind step is 3.5 px and `px-3` is about 10.5 px, not 12 px. Heights, widths, side space and layers are exact, because they read the tokens. Inside spacing is settled when the screens move onto the parts.
- **Drawer and Dialog** close with Escape, move focus in, keep the Tab key inside and give focus back. A pinned Drawer (the editor panel) sits beside the text, so it does not trap the Tab key.
- **DataTable** has no sticky header, row click or tick boxes yet. The list screens do not need them today.
- **Screens on the parts so far:** Home, Posts (and its empty state), Newsletter, Subscribers, List health, the email report, Trash, Media, Help, Agents, Research, Newsletter writing, the activity log, Approvals, Import and export (and the four import flows and the confirm emails), the side menu and the top bar, and Settings with its seven sections. The editor, the email preview and all its drawers and panels are on the parts too. The sign-in and the setup wizard are on the parts too (they keep their own full-screen, centred layout). `packages/dashboard/src/look.test.ts` keeps it that way.
