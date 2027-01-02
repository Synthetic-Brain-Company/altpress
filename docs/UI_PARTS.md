# Shared parts of the admin panel

The parts live once, in `packages/ui`. Screens in `packages/dashboard` import them from `@altpress/ui` and never write their own button, field, card or heading style. The rules for when to use which part are in `docs/UI_RULES.md`. The values (colours, sizes, shadows) are in `docs/design-tokens.json` and `packages/dashboard/src/tokens.css`.

Every part is tested in `packages/ui/src/parts.test.ts`. The dashboard scans the parts for class names (`@source "../../ui/src"` in `styles.css`).

| Part | What it is | Main props |
|---|---|---|
| `Page` | Wraps every screen: side space 32 px (16 px on a phone), top and bottom 24 px, one width | `width`: `wide` (1280), `form` (720), `full` |
| `PageHeader` | The one 24 px title, with a back link, a line of help and buttons | `title`, `back`, `description`, `actions` |
| `SectionHeader` | A 20 px title for a part of a page, or 16 px inside a card | `title`, `description`, `actions`, `inCard` |
| `Button` | Five kinds, three sizes (32, 36, 40 px) | `kind`: primary, secondary, ghost, danger, agent. `size`, `icon`, `busy` |
| `IconButton` | A square ghost button. Always has a spoken name and a tooltip | `label`, `icon`, `size` |
| `Field` | Label, control, then help text or an error | `label`, `htmlFor`, `help`, `error` |
| `Input`, `Select`, `Textarea` | 36 px controls with 16 px text on a phone | the usual element props |
| `Switch` | An on and off setting that saves at once | `checked`, `onChange`, `label` |
| `Checkbox` | For picking items in a list | the usual input props |
| `Card`, `CardHeader` | A raised box with a border, no shadow | `size`, `padding`, `agent`, `interactive` |
| `Tabs` | Underline tabs for views of the same list. Arrow keys move | `label`, `tabs` (with `count`), `value`, `onChange` |
| `SideNav` | The left menu. Settings only | `label`, `items`, `value`, `onChange` |
| `Segmented` | Two to four options that change how something is shown | `label`, `options`, `value`, `onChange` |
| `DataTable` | An outlined box with a shaded header row and 48 px rows | `label`, `columns`, `rows`, `rowKey` |
| `List` | Short list with 40 px rows | `items` |
| `DescriptionList` | Key and value pairs | `items` |
| `StatusPill` | Icon and word, from the one status table in DESIGN.md | `status` |
| `Tag`, `CountBadge` | A label (never a status colour), and a small number | `kind` for the badge |
| `Alert`, `InlineError` | A note (info, success, warning, danger, agent) and a short error | `kind`, `title`, `actions` |
| `EmptyState` | What is missing, and the one next step | `icon`, `title`, `action` |
| `Skeleton` | Rows shaped like the content, shown after 300 ms | `rows`, `delayMs` |
| `Drawer`, `Dialog` | A side panel (384 px) and a centred box (480 px) | `open`, `title`, `onClose`, `footer` |
| `RowMenu` | The "..." menu at the end of a table row (moved from the dashboard) | `label` |

## Known gaps (on purpose)

- **Spacing.** The app's root font is 14 px, so one Tailwind step is 3.5 px and `px-3` is about 10.5 px, not 12 px. Heights, widths, side space and layers are exact, because they read the tokens. Inside spacing is settled when the screens move onto the parts.
- **Drawer and Dialog** close with Escape, move focus in, and give focus back. They do not trap the Tab key yet. That comes with PR 7, when the real drawers move over.
- **DataTable** has no sticky header, row click, tick boxes or "1 to 50 of 4,210" footer yet. PR 4 adds what the list screens need.
- Only `pages/coming-soon.tsx` uses the parts so far (and `posts.tsx` uses `RowMenu`).
