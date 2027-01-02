# Session log

One entry per working session, newest at the top. At the start of a session, read the last 2 entries only. The `log-session` skill adds entries.

## Entry format

```
## Session NN: <title> (branch `<name>`)

**Date:** YYYY-MM-DD
**Scope:** what was asked
**Done:** what changed: features, packages, migrations (and whether they are additive), API and MCP changes, changesets
**Decisions:** choices made and why. Link new entries in docs/DECISIONS.md
**Checked:** the exact commands run and their results. Include failures and flaky tests
**Not done:** what is left, open questions, anything the owner must do (labels, secrets, the version PR)
**Status:** Complete | Blocked

---
```

---

## Session 163: email redesign, PR B, the newsletter frame (branch `feat/email-newsletter`)

**Date:** 2027-01-02
**Scope:** The newsletter, the test email and the email preview use the same fixed look as the transactional mail. Decision D-183.
**Done:** `newsletterFrame` (new, in `packages/email`). `renderEmail` takes a `frame` option. The issue routes and the send workflow pass the new frame. Post styles for email are in `look.ts`. The preview screen needed no change.
**Decisions:** D-183. No new package. No existing test was changed.
**Checked:** new tests seen failing first. The postal address test still passes, because the address keeps its one-block form. Tracking, braces and plain text are unchanged.
**Not done:** PR C (dark mode, logo setting and upload). The older plain page in `renderEmail` is still there for callers without a frame.
**Status:** Complete

---

## Session 162: email redesign, PR A, the frame and the transactional mail (branch `feat/email-frame`)

**Date:** 2027-01-02
**Scope:** Mridu answered the three questions: add the packages, one fixed look for all themes (transactional and marketing), the blog name as text with a logo when one exists. Decision D-182.
**Done:** `packages/email/src/templates` (new): `look.ts`, `frame.tsx`, `transactional.tsx`. The sign-up confirm, invite, reminder, choices-link and sign-in emails now also carry styled HTML. Text parts are unchanged.
**Decisions:** D-182. Packages added with approval. `tsconfig.base.json` got `jsx: react-jsx`.
**Checked:** new tests seen failing first. A first try with the `@react-email/components` bundle broke the Workers test pool (Tailwind inside it is over 1 MiB), so the small packages are used instead. Worker bundle +150 KB compressed.
**Not done:** PR B (newsletter design, preview), PR C (dark mode, logo setting and upload).

## Session 161: dashboard polish (branch `refactor/dashboard-polish`)

**Date:** 2027-01-02
**Scope:** Mridu asked for one PR that improves the dashboard, inside the look rules. Decision D-181.
**Done:** Audited 11 screens on desktop and phone. Fixed the crowded editor bar, plain-text loading lines, a dead "Import posts" button, a doubled "API key" label, the Agents budget label, and the cut-off tab in the phone settings menu.
**Decisions:** D-181. No new package. No existing test was changed. The `frontend-design` plugin was not enabled in the session, so the general design rules were used.
**Not done:** Raw `<button>` tags in the sidebar, Posts, Subscribers and Research (14). Empty states for pages that only have a loading line. Agents card heights.
**Status:** Complete

---

## Session 160: the Manage subscription page, wording (branch `fix/preferences-wording`)

**Date:** 2027-01-02
**Scope:** Mridu tried to subscribe through the footer link "Manage subscription" and got no email. Decision D-180.
**Done:** Traced it. The message on the screen came from `/preferences`, which mails a link only to confirmed readers and answers every address the same. Sign-up (`/subscribe`) was not the cause, and Mridu confirmed it works. The preferences form and its answer now say "Not on the list yet? Use the sign-up box on the home page." with a link. The answer is still the same for every address.
**Decisions:** D-180. No new package. No existing test was changed.
**Checked:** the preferences tests (new one seen failing first), typecheck, lint.
**Not done:** The two earlier people who got no confirm email may have used the same footer link. Not confirmed.
**Status:** Complete

---

## Session 159: admin look, PR 8 of 8, the look guard (branch `test/look-guard`)

**Date:** 2027-01-02
**Scope:** PR 8 of Mridu's fix list: the sign-in and the setup wizard on the parts, and a test that keeps every screen there. Decision D-179.
**Done:** `packages/dashboard/src/look.test.ts` (new) scans every screen for typed-in sizes and colours, local style constants, window heights, colour classes that `tokens.css` does not define, and routed pages without `Page`. It found Analytics, Home, the frame, the bottom bar, the user menu, the sign-in and the setup wizard, and they are fixed. `Button` has a `block` option. `CLAUDE.md`, `DESIGN.md`, `docs/SCREENS.md` and `docs/UI_PARTS.md` point at the rules.
**Decisions:** D-179. No new package. No existing test was changed.
**Checked:** typecheck, lint, unit tests, the whole browser suite on desktop-light and phone-dark.
**Not done:** Before and after pictures (I cannot attach pictures from this session). This closes the eight-PR list.
**Status:** Complete

---

## Session 158: admin look, PR 7 of 8, the editor and the drawers (branch `refactor/editor-and-drawers`)

**Date:** 2027-01-02
**Scope:** PR 7 of Mridu's fix list: the editor screens and every drawer on the shared parts. Decision D-178.
**Done:** The reader, publish and phone menu drawers and the editor side panel use one `Drawer` part (384 px, Tab trap, Escape, focus back). The editor panel has Post, Research and SEO tabs in its header. The editor, the email panel, the email preview (Desktop and Phone as one `Segmented`), the link box, the table and callout strips, the "/" menu and the three letter checks use the shared buttons, fields and alerts. The editor column is 720 px. The title has its own size token.
**Decisions:** D-178. No new package. No existing test was changed.
**Checked:** typecheck, lint, unit tests, the whole browser suite on desktop-light and phone-dark, a new browser test (`tests/e2e/editor-drawers.spec.ts`).
**Not done:** PR 8. Before and after pictures (I cannot attach pictures from this session).
**Status:** Complete

---

## Session 157: admin look, PR 6 of 8, one Settings layout (branch `refactor/settings-layout`)

**Date:** 2027-01-02
**Scope:** PR 6 of Mridu's fix list: one layout for Settings. Decision D-177.
**Done:** Settings is a `Page` with the title across the top and the menu (`SideNav`, 176 px) on the left from 1024 px. Below 1024 px the menu is one row of links that scrolls sideways. Publication, Site design, Site code, Email sending, Team, Tags and categories and Agent keys and API all start with a `SectionHeader` and use `Card`, `Field`, `Button`, `Switch`, `DataTable` and `Alert`. Domain, Backups and Danger zone are not shown until they are built. The colours of the Site design pictures live in one named object. The last phone rule in `styles.css` is gone.
**Decisions:** D-177. No new package. One existing test line changed (see below).
**Checked:** typecheck, lint, unit tests, the whole browser suite on desktop-light and phone-dark, a new browser test for the layout (`tests/e2e/settings-layout.spec.ts`).
**Existing test changed:** `tests/e2e/ui-parts.spec.ts`. It said a phone page has 14 px side space "until the old rule goes in PR 6". The rule is gone, so it now says 16 px (the token). This needs the `approved-test-change` label.
**Not done:** PRs 7 and 8. Before and after pictures.
**Status:** Complete

---

## Session 156: admin look, PR 5 of 8, the agent and data screens (branch `refactor/agent-and-data-screens`)

**Date:** 2027-01-02
**Scope:** PR 5 of Mridu's fix list: agent and data screens, side menu and top bar onto the shared parts. Decision D-176.
**Done:** Agents, Research, Newsletter writing, activity log, Approvals, Import and export with its four import flows and the confirm emails, the side menu (20 px icons) and the top bar (steps with links). Three small additions to the parts (`Kbd`, `FileButton`, an `id` on `SectionHeader`).
**Decisions:** D-176. No new package. No existing test changed.
**Checked:** typecheck, lint, unit tests, the whole browser suite on desktop-light and phone-dark. The suite showed that the narrow page width cannot be used for Research and Newsletter writing, because an existing test wants the same side space as Posts. Both use the wide width, and D-176 says so.
**Not done:** PRs 6 to 8. Before and after pictures.
**Status:** Complete

---

## Session 155: admin look, PR 4 of 8, the list screens (branch `refactor/list-screens`)

**Date:** 2027-01-02
**Scope:** PR 4 of Mridu's fix list: move the list screens onto the shared parts. Decision D-175.
**Done:** Home, Posts, Newsletter, Subscribers, List health, email report, Trash, Media and their helpers moved onto `Page`, `PageHeader`, `Tabs`, `DataTable`, `Pager`, `EmptyState`, `Skeleton`, `Alert`, `Pill` and `Button`. Seven small additions to the parts.
**Decisions:** D-175. No new package. No existing test changed.
**Checked:** typecheck, lint, 712 unit tests, the whole browser suite on desktop-light and phone-dark. The suite found three real problems on the way (tabs wider than a phone, a polite banner that became an alarm, side space 28 px against 32 px). All three were fixed in the code, not in the tests.
**Not done:** PRs 5 to 8. Before and after pictures.
**Status:** Complete

---

## Session 154: admin look, PR 3 of 8, the shared parts (branch `feat/ui-parts`)

**Date:** 2027-01-02
**Scope:** PR 3 of Mridu's fix list: build the shared parts in `packages/ui`. Decision D-174.
**Done:** 21 parts plus RowMenu moved over; `docs/UI_PARTS.md`; dashboard depends on `@altpress/ui`; `styles.css` scans the parts; `ComingSoon` is the one screen on `Page`.
**Decisions:** D-174. No new package (everything was in the lockfile).
**Checked:** 29 unit tests written first and seen to fail; typecheck; lint; the dry-run build (every class of the parts is in the built CSS); the Help screen in a real browser on desktop and phone; the whole browser suite on two projects.
**Not done:** PRs 4 to 8. Focus trap in Drawer and Dialog (PR 7). Table footer, sticky header and row click (PR 4). Before and after pictures.
**Status:** Complete

---

## Session 153: admin look, PR 2 of 8, the rule file (branch `feat/admin-tokens`)

**Date:** 2027-01-02
**Scope:** PR 2 of Mridu's fix list: drop in the token files and the rules, add the missing colours. Decision D-173.
**Done:** `tokens.css`, `docs/design-tokens.json`, `docs/UI_RULES.md` added; `styles.css` reduced to imports, `.post-text` and the phone rule; `DESIGN.md` points at the files; shadows and scrims on menus and drawers use the named values.
**Decisions:** D-173.
**Checked:** typecheck, lint, the three new browser journeys on desktop-light and desktop-dark, the whole browser suite on desktop-light and phone-dark, a dry-run build, and the built CSS was read to confirm the light, dark and system switch survives.
**Not done:** PRs 3 to 8 of the list. Before and after screenshots for the PR. The 32 px side space (PR 3).
**Status:** Complete

---

## Session 152: admin look, PR 1 of 8, stop the window scrolling (branch `fix/frame-scroll`)

**Date:** 2027-01-02
**Scope:** Mridu sent the fix list "AltPress admin panel: issues and how to fix them" (27 issues, 8 PRs) and asked to do it before the email and subscriber work. This is PR 1: issues 1, 2 and 3. Decision D-172.
**Done:** the frame scrolls only the page area; the editor panel no longer uses window height; Agents, Research and Newsletter writing have side space; the four sideways-scroll table boxes are positioned.
**Decisions:** D-172.
**Checked:** `pnpm typecheck` (22 of 22), `pnpm lint`, the whole browser suite on desktop-light and phone-dark. Failures on the way, all fixed: the list page had too few rows to overflow (the test now uses a short window), the phone test found the Posts table pushing the page sideways once `main` was positioned (the table boxes are positioned too), and a side space check assumed 32 px where the app gives 28 px (root font size 14 px).
**Not done:** PRs 2 to 8 of the list. PR 2 needs the four token files (`tokens.json`, `tokens.css`, `component-rules.md`, `README.md`) from Mridu's shared folder `altpress-admin-ui`. Before and after screenshots for the PR. PR 15 (email opens and timeline) is paused on its own branch with no commits; the Resend custom tag test is still open. The subscriber confirm email problem on the real install is waiting for Mridu's answers.
**Status:** Complete

---

## Session 151: site stats with no cookies (branch `feat/site-stats`)

**Date:** 2027-01-02
**Scope:** PR 14 of the 15. Count visits to the public pages with no cookies, and show them on the Analytics screen. Decision D-171.
**Done:**
- Migration 0037 adds `site_views` (additive: one table, two indexes). `packages/core/src/site-stats.ts` records a view and a ping, removes rows older than 90 days (in the 5-minute clock), and builds the numbers.
- `/e/v` and `/e/p` (no login, always 204, no cookie, no address kept). `GET /api/v1/analytics/site` for the owner and editors.
- The stats script is written into each indexable reader page. The content policy allows that one script by its hash, and `connect-src 'self'`.
- The Analytics screen replaces "Coming soon".
**Decisions:** D-171.
**Checked:** `pnpm typecheck` (22 of 22), `pnpm lint`, `pnpm vitest run` (1327 tests), `pnpm test:workers` (1496), `pnpm test:access`, `pnpm test:approval`, `tests/privacy`, the browser tests on two projects, dry-run build. The first browser run failed twice, and both were real: the test site is on a data centre network here, so robots-by-network dropped the test visit (fixed for the local test site only); and the Google ID test now waited for a hash that every page has (it waits for `'strict-dynamic'`).
**Not done:** PR 15 (email opens and reader timeline with consent). The queue and daily job. A year range. Agents reading the numbers.
**Status:** Complete

---

## Session 150: readable update notes (branch `feat/readable-update-notes`)

**Date:** 2027-01-02
**Scope:** Mridu asked for `altpress update` to be easier to read. Branched from `main` after the 0.2.5 release (#160, published). Decision D-170. Not one of the 15 PRs.
**Done:**
- The release #160 was opened by hand (the Release workflow fails at its formatter step before it opens the PR). Mridu merged it, and CI published `@altpress/altpress` 0.2.5 and the `v0.2.5` release.
- `tidyNotes` turns GitHub's release text into short plain lines. The update prints a heading for each version, a dot for each change, the address of the full notes, and a yellow "Note:" line before the question.
- Colour and marks in the pretty terminal; the same lines in a plain one.
**Not done:** the Release workflow still fails at its formatter step, so each release PR must be opened by hand. It needs its own fix.
**Next:** PR 14, site stats with no cookies.

## Session 149: dashboard on a phone, PR 13 of 15 (branch `feat/phone-layout`)

**Date:** 2027-01-02
**Scope:** Branched from `main` after Mridu merged #158. Decision D-169.
**Done:**
- Bottom bar (Home, Posts, Approvals with count, Readers, More) and a "More" sheet with the whole menu. The side menu hides below 1024 px.
- Fits: 16 px page sides, top bar, Approvals stacked, Settings wrapped, one-column grids, two scrolling boxes. Found by measuring 19 screens at 390 px: Home, Subscribers and the Activity log spilled. CI then found Posts spilled too (the filter row), which an empty local site hid. The Activity log now drops its Result column on a phone.
- Six phone journeys in all four browser projects. CI failed twice (Posts spill and a scroll box with nothing to focus; then the Subscribers table). Data builds up across the four browser projects, so I now check with the whole suite on two projects.
**Not done:** a phone-sized Home, swipe to approve, moving the `@desktop` journeys to phone. `playwright.config.ts` still has an old comment (protected file).
**Next:** PR 14, site stats with no cookies.

## Session 148: pages, site menu and publication name, PR 12 of 15 (branch `feat/site-settings-pages`)

**Date:** 2027-01-02
**Scope:** Branched from `main` after Mridu merged #157. Decision D-168.
**Done:**
- Checked first what existed: no way to rename the site, no way to make a page, no way to reach a page from the site.
- `POST /posts` takes `kind` (`post` or `page`). "New page" on the Posts list, "Start a page" on the new screen.
- A site menu of up to 6 published pages. `GET/PATCH /settings` carry `menu`. Both reader themes draw it after Home and Search. An unpublished page drops out of the header at once.
- Settings > Publication: the name, and the menu.
**Not done:** outside links in the menu, a footer menu, a logo. A page can still be emailed like a post.
**Next:** PR 13, the phone layout of the dashboard.

## Session 147: email report, PR 11 of 15 (branch `feat/issue-report`)

**Date:** 2027-01-01
**Scope:** Branched from `main` after Mridu merged #156. Decision D-167.
**Done:**
- A report page for each sent email, with delivery numbers, verified clicks and a table of links. New read-only route `GET /api/v1/issues/{id}`.
- Found and fixed a bug: the issues list never sent `clicks` although `docs/API.md` said so, so the Newsletter page and the Home card never showed clicks. A test failed first.
- Human opens, finished reads, how far people read and web sources are named as "Not counted yet".
**Not done:** the web half of the post report (needs analytics).
**Next:** PR 12, site settings, pages and menu.

## Session 146: reader profile and list health, PR 10 of 15 (branch `feat/subscribers-screens`)

**Date:** 2027-01-01
**Scope:** Branched from `main` after Mridu merged #155. Decision D-166.
**Done:**
- A reader profile drawer on the Subscribers page, with a timeline of what we keep. New read-only route `GET /api/v1/subscribers/{id}` (additive, in `docs/API.md`).
- A List health page with bounce rate, spam reports, never confirmed and quiet readers, and a banner. Worked out from the counts, no new route.
**Not done:** quiet readers and the "still want this?" email, topics and "reads to the end" columns, bulk actions.
**Next:** PR 11, the post report and issue report.

## Session 145: editor side panel, PR 9 of 15 (branch `feat/editor-side-panel`)

**Date:** 2027-01-01
**Scope:** Branched from `main` after Mridu merged #154. Decision D-165. Mridu chose to split the old PR 9: this PR has the side panel and word count. History and the draft preview come later.
**Done:**
- One side panel with Post, Research and SEO tabs, beside the text on a wide screen and full screen on a phone. It replaces the two pop-up drawers.
- A word count and reading time on the Post tab.
- Older unit and browser tests for the two drawers were changed to match the panel (the behaviour they checked is kept: cover buttons, address at the top, subject line saved).
**Not done:** post history, draft preview, agent actions in the "/" menu.
**Next:** the history and draft preview PR (needs a table and a private link), then PR 10: subscribers, reader profile, list health.

## Session 144: email preview screen, PR 8 of 15 (branch `feat/email-preview`)

**Date:** 2027-01-01
**Scope:** Stacked on PR #153 (Home). Decision D-164. PR #151 was merged by Mridu.
**Done:**
- A screen that shows the post as an email: subject and preview text, desktop and phone, light and dark mail app, a test email. A new "Email preview" button in the editor opens it.
- New route `POST /api/v1/issues/preview` (additive, in `docs/API.md`), with worker tests written first.
**Not done:** reply-to address, last test time, spam score.
**Next:** PR 9 of 15, stacked on this one: the editor side panel (Post, Research, SEO), the Preview button for drafts, word count and history.

## Session 143: Home with reader numbers, PR 7 of 15 (branch `feat/home-numbers`)

**Date:** 2027-01-01
**Scope:** Stacked on PR #152 (posts list). Decision D-163.
**Done:**
- Home has Subscribers and Delivered tiles and a Last send card. The old "shows here when built" line is gone.
- Reader parts hide for people who cannot see readers.
- Tests first: unit cases for the tiles and the card, 3 browser journeys on four projects (12 runs).
**Not done:** attention and finished-read numbers and charts (analytics, after the 15 PRs).
**Next:** PR 8 of 15, stacked on this one: the email preview screen and its checks.

## Session 142: posts list as designed, PR 6 of 15 (branch `feat/posts-list-look`)

**Date:** 2027-01-01
**Scope:** Stacked on PR #151 (publish drawer). Decision D-162. PRs #147 to #150 were merged by Mridu in order with no conflicts, which confirmed the stacking approach.
**Done:**
- The posts list has one "..." menu per row, tag pills and no "None". The screens file is saved as pictures in `docs/screens/`.
- Browser tests on all four projects.
**Changed plan:** the shared-parts PR and the Home PR become separate, smaller PRs. Shared parts without a user would be dead code, so each one is added where a screen first needs it (the row menu here).
**Next:** PR 7 of 15, stacked on this one: Home with the reader numbers and the last send.

## Session 141: publish drawer, PR 5 of 15 (branch `feat/publish-drawer`)

**Date:** 2027-01-01
**Scope:** Stacked on PR #150 (tasks, tables, callouts). Decision D-161.
**Done:**
- Publish and Schedule open a drawer: where it goes, who gets the email, subject and preview, when, a checks list, and a main button that names the action and the reader count.
- A writer can now publish and email in one step. The agent-text warning moved into the drawer.
- Tests written first and seen to fail: 14 unit tests and 4 browser journeys (run on desktop and phone, light and dark).
**Not done:** email at the moment a scheduled post goes live (needs a server change), "email only", the email preview (PR 8).
**Next:** PR 6 of 15, stacked on this one: the look of the dashboard (shared parts, layout, screens pictures).

## Session 140: task lists, tables and callouts, PR 4 of 15 (branch `feat/editor-more-blocks`)

**Date:** 2027-01-01
**Scope:** Editor PR of the 15-PR plan. Stacked on PR #149 (which sits on #148 and #147). Decision D-160.
**Done:**
- Task lists, tables and callouts in the editor, in the "/" menu, with small control strips for tables and callouts.
- Web HTML, email HTML, Markdown and plain text render all three. Margin, Concrete and the email styles cover them.
- Packages: `@tiptap/extension-table` added, `@tiptap/extension-list` listed. Lockfile committed, licence check passes.
- Tests written first and seen to fail: renderer tests, "/" menu tests and four browser journeys (24 runs on desktop and phone, light and dark, all green).
**Not done:** image captions, embeds (a later PR in this series).
**Next:** PR 5 of 15, stacked on this one: the publish drawer.

## Session 139: floating menu and "/" menu, PR 3 of 15 (branch `feat/editor-floating-and-slash-menus`)

**Date:** 2027-01-01
**Scope:** Editor PR of the 15-PR plan. Stacked on PR #148 (which is stacked on #147). Decision D-159.
**Done:**
- A small menu over selected words (Tiptap `BubbleMenu`), and a "/" block menu with filter, arrow keys, Enter, Escape and mouse. No new package.
- Fixed a flaky browser test in PR #148 (keyboard selection was not seen by the editor in slow CI runs). The fix was merged forward into this branch.
- Tests written first and seen to fail: `slash-menu.test.ts` and the three browser journeys.
**Not done:** agent actions in the "/" menu (side panel PR), more blocks (PR 4).
**Next:** PR 4 of 15, stacked on this one: tables, task lists, callouts, image captions and the other blocks.

## Session 138: editor links and text styles, PR 2 of 15 (branch `feat/editor-links-and-styles`)

**Date:** 2027-01-01
**Scope:** Editor PR of the 15-PR plan. Stacked on `feat/open-and-edit-posts` (PR #147). Decision D-158.
**Done:**
- Toolbar: Undo, Redo, Underline, Strikethrough, Code, Link, Divider, Clear formatting. Link box with Ctrl K, address check, Remove link. No new package (Tiptap 3 `StarterKit` has them).
- Tests written first and seen to fail: the address cleaner and three browser journeys.
**Found:** in the test browser the cursor jumps to the end after Home then an arrow key (also before this change). Browser tests select with `selectText` instead. Not known if a writer meets it.
**Next:** PR 3 of 15, stacked on this one: the floating menu on selected text and the "/" block menu.

## Session 137: open and edit posts, PR 1 of 15 (branch `feat/open-and-edit-posts`)

**Date:** 2027-01-01
**Scope:** Mridu found the app unfinished: no way to edit a post, no newsletter option while publishing, a thin dashboard and a basic editor. I wrote a plan of 15 PRs. Mridu said yes to the free Tiptap packages, left the order to me, and asked for stacked PRs merged in order. Decision D-157.
**Done:**
- The title in the posts list is a link to the editor. Each row has Edit, and a live post has View. The table scrolls sideways on a narrow window.
- Tests written first and seen to fail: the browser test and the `viewAddress` test. The browser test also found the phone problem.
**Not done:** a Preview button for drafts (no route for it yet). It moves to the editor side panel PR.
**Next:** PR 2 of 15, stacked on this one.

## Session 136: post settings panel and the address (branch `fix/settings-panel-buttons`)

**Date:** 2027-01-01
**Scope:** Mridu sent a picture of the post settings panel (cover buttons squeezed), then said the address does not follow the title and should not come last. Decision D-156.
**Done:**
- Cover buttons stay on one line; the row wraps. A draft's address follows its title (server rule in `packages/core`), the panel shows the new address at once, and the Address field is first in the panel.
- Tests written first and seen to fail: the browser test for the buttons, and 3 of the 9 server tests.
**Not tried:** a real browser at the same zoom and font as Mridu's screen (the buttons were checked at a 320 px window).
**Next:** analytics. Mridu asked for a plan from `docs/ANALYTICS.md`, no code yet.

## Session 135: prettier setup output (branch `feat/pretty-setup-output`)

**Date:** 2027-01-01
**Scope:** Mridu asked for colour, check marks and progress in the setup command. Decision D-155.
**Done:**
- New `ui.ts` (no package): banner, questions, a spinner with `[n/12]`, a check or cross for each step, the time for slow steps, and a clear last screen. `setup.ts` got separate steps for the KV namespace, the file bucket, the sample posts and the helper agents switch.
- 24 tests in `ui.test.ts`. Plain output is tested to be identical to the old text.
**Not tried:** a real install with the new output, and a real Windows console without Git Bash.
**Next:** Mridu runs the setup again once the new version is on npm.

## Session 134: failed first deploy (branch `fix/setup-errors`)

**Date:** 2027-01-01
**Scope:** first real install on Mridu's Cloudflare account failed at the deploy (cron trigger "only partially updated"). Decision D-154.
**Done:**
- A failed command shows up to 14 lines and 1,500 characters of the reason. The clean-up now removes a Worker that a failed first deploy made, and says what Cloudflare answered if a removal fails.
- New tests in `partial-deploy.test.ts` fail before the fix and pass after it. `spawn-plan.test.ts` changed for the new limits.
**Not tried:** a real install after the fix. The real cause of the cron refusal is still unknown.
**Next:** Mridu deletes the left-over Worker, database, KV namespace and bucket named `altpress-altsend-blog` in the Cloudflare dashboard, then runs the command again with the new release and pastes the full error if it fails again.

## Session 133: package name @altpress/altpress (branch `chore/package-name`)

**Date:** 2027-01-01
**Scope:** rename the npm package from `create-altpress` to `@altpress/altpress`, and change the install command in the docs. Decision D-153.
**Not tried:** a real publish. `NPM_TOKEN` must be allowed to publish to the `@altpress` org.

## Session 132: create-altpress on npm (branch `chore/npm-package`)

**Date:** 2027-01-01
**Scope:** make `create-altpress` publishable, so `npm create altpress@latest` can work.
**Done:**
- Public package settings, own ID maker instead of `@altpress/ids`, a build before pack, tests that keep it self-contained. Decision D-152. `docs/DEPLOYMENT.md` says how to make the token.
- Packed the package, installed the tarball alone in an empty folder and ran `--dry-run`: it works.
**Not tried:** a real publish. It needs `NPM_TOKEN`, which only Mridu can make. The release PR #137 was opened by hand because the organization blocks the workflow from doing it.
**Next:** Mridu adds `NPM_TOKEN`, merges this and the next release PR. Then step 2 of the real install.

## Session 131: Sample content (branch `feat/sample-content`)

**Date:** 2027-01-01
**Scope:** Prompt B: 4 sample posts and 1 sample page on a new site, and one button to remove them.
**Done:**
- Migration 0036 (`is_sample` on posts and media). `packages/core`: `installSamples`, `removeSamples`, `sampleSummary`, the sample text and four pictures drawn by `scripts/make-sample-pictures.mjs`. Decision D-151.
- The setup command saves the `samples.pending` flag. The Worker installs on the first request (`withSamples`). The update command does not.
- Send refusals (`assertNotSample`, test email), kept out of RSS, sitemap, `llms.txt` and export, `noindex` on sample pages.
- `GET` and `DELETE /api/v1/samples` (Owner and Editor only), `isSample` and `sampleCounts` on the posts list, `?includeSamples=true` on exports.
- Dashboard: banner on Home and Posts, Sample badge, Home counts without samples, "Include sample posts" box.
- Tests: a Workers test file with 42 cases, an access test, a picture test, dashboard and create-altpress tests.
**Not tried:** a real site. No browser test (the browser test site already has posts, so samples never install there). The banner was not looked at in a browser.
**Next:** merge, then the demo site (Prompt C).

## Session 130: Concrete reader theme (branch `feat/theme-concrete`)

**Date:** 2026-12-31
**Scope:** Prompt A, step 2: Concrete on the same pages as Margin, and the theme choice on the Site design screen.
**Done:**
- `packages/theme-concrete` (MIT), three font files with OFL text, `theme-kit` got `shortDate`. Decision D-150.
- `design.readerTheme` (`margin` or `concrete`) in core, `GET` and `PATCH /api/v1/settings`, `docs/API.md`. No migration. Owner only; activity log and content version bump come from `setSetting`.
- Worker picks the theme per request (`themeFor`); small pages follow it. Site design screen: Margin and Concrete cards, a Concrete preview, a note that Concrete ignores accent and headings.
- Tests: Concrete unit tests, fonts test, Workers test for the setting (owner, editor, key, MCP, activity, content version, small pages), access test, dashboard test, e2e (UI choice, axe on 8 pages in both modes at 1280 and 390, side column links).
- Changeset `theme-concrete.md` (minor).
**Not tried:** a real site. Pages 63 to 86 were compared by eye on pages 63 to 67 only. Concrete hover movement was not looked at in a real browser.
**Next:** merge, then `feat/sample-content`.

## Session 129: Margin reader theme (branch `feat/theme-margin`)

**Date:** 2026-12-31
**Scope:** Prompt A, step 1: the small MIT theme kit, the Margin theme on all MVP reader pages, Margin as default, rename `theme-default` to `theme-margin`.
**Done:**
- `packages/theme-kit` (view types, `escapeHtml`, `contrastRatio`) and `packages/theme-margin` (CSS, markup, three font files with OFL text). Decision D-149.
- Reader pages use views and the theme: home, post and plain pages, category, tag, search, not found. Sign-up steps and email choice pages are themed by `plain-page.ts`.
- CSP has `font-src 'self'` (reader and sign-up pages). Guard hook and licence check know the new names. CLAUDE.md repo map, README, CONTRIBUTING, DEPLOYMENT updated.
- Tests: theme-kit and theme-margin unit tests (contrast of every pair, no script, escaping, weight), Workers test for the themed small pages, `tests/e2e/reader.spec.ts` (axe on 8 pages in light and dark, wide and narrow, no script, no cookie, nothing from outside, menu, focus, dark follows device).
- Changeset `theme-margin.md` (patch).
**Not tried:** a real site. No picture of the design PDF pages 32 to 38 (404, dark mode, phone views) was compared by eye. Italic body text uses one italic file (weight 400).
**Next:** merge, then `feat/theme-concrete`, and `feat/sample-content`.

## Session 128: MVP launch prep (branch `chore/mvp-launch-prep`)

**Date:** 2026-12-31
**Scope:** The MVP launch prompt from Mridu: `--from`, hide risky site code, sign-in email limit, agents start off, release prep. No new features.
**Done:**
- `--from <folder>` for setup and update (D-145): `local.ts`, `flags.ts`, tests with the fake `cf`.
- Tag Manager and the three code boxes hidden, refused in `PATCH /settings`, ignored on reader pages, stored values kept (D-146). Changes D-142. Six tests of D-142 were changed on purpose (Mridu's instruction).
- Rate limit binding `SIGNIN_LIMITER` on `/auth/sign-in/magic-link`, 3 a minute for each IP and email pair, fingerprint key, same answer when limited (D-147). Added to the Worker config and to the template of setup and update.
- Helper agents were ON by default. Now setup saves `agents.controls` with both paused (D-148). No migration.
- Changeset `mvp-launch.md` (minor), README Status line, DEPLOYMENT.md first-deploy guide, API.md, SECURITY.md.
**Not tried:** a real Cloudflare account, the real rate limit binding, `--from` on Windows Git Bash.
**Known limit:** the sign-in limit key holds the email, so one IP address can still try many different addresses.
**Next:** merge, then Prompt A (themes: Margin first) and Prompt B (sample content).

## Session 127: Browser tests (branch `test/browser-tests`)

**Date:** 2026-12-31
**Scope:** "PR 131 is merged, go with the browser tests"
**Assumptions:** the tests start the real site on this computer and read email from a test-only route (D-144). Journeys that need Resend, import files or a picture upload are left for later.
**Done:** `tests/e2e/` (sign-in, publish and read, subscribe and confirm, agent approval, site code, every screen with axe-core, a stranger) in four projects. The start script, `GET /api/test/outbox` with a Workers test, the dev toolbar switched off, `test:e2e` fails with no files. Real bugs found and fixed: a new post opened read-only, low contrast in the Site design preview, and a D-142 test that never ran.
**Found, not fixed:** the dashboard does not shrink to a phone (`@desktop` journeys skip phone widths).
**Not tried:** the CI job (the first run is on the PR), a post with a picture, sending, import and export.
**Status:** Complete

---

## Session 126: The privacy test suite (branch `test/privacy-suite`)

**Date:** 2026-12-31
**Scope:** "go with the privacy test suite"
**Assumptions:** only rules that can be tested with what is built (D-143). Level-2 consent and the site script are not built, so they are listed as not tested.
**Done:** four files in `tests/privacy/` (31 tests), `--passWithNoTests` removed from `test:privacy`, TESTING, ROADMAP, DEPLOYMENT and the CLAUDE.md status line updated, D-143. Mutation check: 14 changes (IP kept in a limiter key, IP logged, auth IP hook removed, a cookie on two routes, storage in the layout, a personal code in an email link, a person who left put back, an agent naming the import). All were caught. One change cannot matter (an import conflict rule that never runs).
**Not tried:** the pages in a real browser.
**Status:** Complete

---

## Session 125: Site code, Google Analytics and Tag Manager (branch `feat/site-code`)

**Date:** 2026-12-31
**Scope:** "have we updated the setup pages where authors will put the Exa API key? We also need options to include Google Tag Manager and Google Analytics ids ... Also need code/snippet injection in the header and body. For this make a decision, then update the relevant docs and then write code."
**Assumptions:** Mridu chose the recommended answer to four questions: a new Settings > Site code page, Owner and person only, a narrow security rule for Google IDs and a wide one only for custom code, and the code loads for everyone with a consent warning to the owner. I added: three code boxes of up to 10,000 characters, the ID patterns in D-142, and reader pages only (five pages, not feeds, admin or emails).
**Done:** D-142 and the docs first (API, SECURITY, ARCHITECTURE, ANALYTICS, PRD, SCREENS 29, ROADMAP). Then: `site-code.ts` in core (get, save, read for the server), the page code and header builder in the worker (`readerPageCode`, SHA-256 pinned start-up scripts), the layout and the five reader pages, `siteCode` on `GET` and `PATCH /settings`, the Site code page, the settings menu and route, and a line on the Exa key in wizard step 5. Tests: 22 Workers tests, 1 approval file (6 tests), dashboard tests. Mutation check: 19 changes, 1 survived (GTM minimum length), a test was added and now kills it.
**Not tried:** a real Google Analytics or Tag Manager ID on a real site, and a real browser. The security rule for Tag Manager (`'strict-dynamic'` plus a hash) is built from Google's docs and has not been seen working.
**Status:** Complete

---

## Session 124: Bring the status docs up to date (branch `docs/refresh-status`)

**Date:** 2026-12-31
**Scope:** "update the out of date docs based on what we have discussed. Analytics will come later."
**Assumptions:** "Done" in the phase table means built and tested here, not tried on a real site. Phase 0 stays "In progress" because Mridu's tasks are open. I changed the Status line in `CLAUDE.md` because it said no code exists.
**Done:** README, CLAUDE.md status line, ROADMAP (table, a "Where we are" section, phase 7, after the MVP), PRD (analytics row and build order), ANALYTICS (status note), DEPLOYMENT (CI paragraph), TESTING (privacy and e2e notes), AI_AGENTS (link check note), D-141. Docs only, so no changeset.
**Found while reading:** `pnpm test:privacy` and `pnpm test:e2e` run no tests, `pnpm size` is a placeholder, and CI lacks the additive-migration check, the upgrade test and the dry-run build. Earlier "privacy: pass" results in the PRs only meant "no files". The privacy rules are still tested in `apps/worker/test` (for example `consent.test.ts`).
**Status:** Complete

---

## Session 123: Stop the wide picture warning (branch `fix/picture-check-wide`)

**Date:** 2026-12-31
**Scope:** "go with stopping the wide picture warning" (the question in PR #127).
**Assumptions:** only the width warning goes. The big file warning stays, because a PNG copy can still be heavy (D-140).
**Done:** removed the width note and `WIDE_IMAGE_PIXELS` from the picture check, the help text, API.md. D-140. Changeset added.
**Existing tests changed (Mridu named this change):** in `apps/worker/test/letter-image-check.test.ts` two tests became one ("does not warn about a wide picture"), and "gives all the notes for one picture" expects 2 notes. In `letter-image-check.test.ts` (dashboard) the help text line lost "very wide pictures".
**Status:** Complete

---

## Session 122: Smaller pictures in the email (branch `feat/email-smaller-pictures`)

**Date:** 2026-12-30
**Scope:** "go with smaller copies for the email".
**Assumptions:** only pictures wider than 1200 pixels get a copy (D-139). The copy keeps the picture's type, not WebP, because classic Outlook cannot show WebP. GIF stays as it is. The picture check words (D-138) are not changed, and the PR asks about them.
**Done:** `emailImageSrc` and the `emailPictures` option in the editor, `type=same` on `/media/{id}?w=`, tests. No migration. Docs: D-139, API.md, ROADMAP.md. Changeset added.
**Decisions:** D-139 (Proposed).
**Checked:** see the PR. New tests: editor `email-pictures.test.ts` (12), Workers `image-resize-email.test.ts` (9). Mutation checks: 20 changes, 18 caught, 2 give the same result (`null > 1200` is false anyway, and a WebP entry in the type map is the fallback).
**Not done:** a real send with a real Images binding, and a look in real email programs.
**Status:** Complete

---

## Session 121: Picture check for the letter (branch `feat/letter-image-check`)

**Date:** 2026-12-30
**Scope:** "go with the image size check".
**Assumptions:** it is a button on the letter that checks the letter's pictures on demand, advice only, nothing stored (D-138). It reads the saved size from the database and opens no file. The limits (500,000 bytes, 1200 pixels) are my choice and are constants. Alt text and missing files are checked too, because they come from the same lookup.
**Done:** `extractImages` (editor), `checkImages` (core), `POST /api/v1/newsletter-drafts/{id}/image-check`, `LetterImageCheck` on the letter. No migration. Docs: D-138, API.md, ROADMAP.md, SCREENS.md. Changeset added.
**Decisions:** D-138 (Proposed).
**Checked:** see the PR. New tests: editor `images.test.ts` (8), Workers `letter-image-check.test.ts` (18), approval `image-check-person-only.test.ts` (7), dashboard `letter-image-check.test.ts` and `letter-image-wiring.test.ts`, one case added to `letter-test-email.test.ts`. Mutation checks: 41 changes, all caught after 4 new tests.
**Not done:** a look in a real browser; making smaller copies for the email.
**Status:** Complete

---

## Session 120: Link check for the letter (branch `feat/letter-link-check`)

**Date:** 2026-12-30
**Scope:** "go with the link check".
**Assumptions:** it is a button on the letter that checks its links on demand, advice only, nothing stored (D-137). Own-site links are looked up in the database, not fetched. At most 30 links. The "queue" in `docs/AI_AGENTS.md` and "comments on the draft" are not built.
**Done:** `extractLinks` (editor), `checkLinks` (core, with the private-network rules), `POST /api/v1/newsletter-drafts/{id}/link-check`, `LetterLinkCheck` on the letter. No migration. Docs: D-137, API.md, ROADMAP.md, SCREENS.md. Changeset added.
**Decisions:** D-137 (Proposed).
**Checked:** see the PR. New tests: editor `links.test.ts` (9), Workers `letter-link-check.test.ts` (23), approval `link-check-person-only.test.ts` (9), dashboard `letter-link-check.test.ts` (21) and `letter-check-wiring.test.ts` (1), one case added to `letter-test-email.test.ts`. Mutation checks: 63 changes. Survivors: the `localhost` line (the "no dot" line refuses it anyway) and the click handler on the button.
**Not done:** a real run against real sites; a look in a real browser.
**Status:** Complete

---

## Session 119: Test email from the letter (branch `feat/letter-test-email`)

**Date:** 2026-12-30
**Scope:** "go with the Newsletter agent test email".
**Assumption:** it means a "Send a test to me" button on the letter, using the test email that already exists for posts (D-083). No new route (D-136).
**Done:** `LetterTestEmail` button on the letter in `newsletter-writing.tsx`. A Workers test that proves the existing route works for a real agent letter. A new approval test for the test email. Dashboard, tests and docs only: no core, route or database change. Docs: D-136, ROADMAP.md, SCREENS.md. Changeset added. No migration.
**Decisions:** D-136 (Proposed).
**Checked:** see the PR. New tests: `pages/letter-test-email.test.ts` (7), `pages/letter-test-wiring.test.ts` (1), Workers `letter-test-email.test.ts` (8), approval `test-email-person-only.test.ts` (6). Mutation checks: 13 changes. Survivors: the click handler, the post ID passed to the call, and the "Sending the test…" word, which show only after a click.
**Not done:** a look in a real browser; a real Resend send.
**Status:** Complete

---

## Session 118: "Part 2 of 3" counter (branch `feat/agent-part-counter`)

**Date:** 2026-12-30
**Scope:** "go with the 2 of 3 counter".
**Assumption:** it shows only when the cursor is inside a part with agent text and there are 2 or more parts (D-135).
**Done:** `agentBlockPosition` in `lib/agent-text.ts`; `position` prop and "Part 2 of 3" in the warning; the editor page keeps it up to date on create, update and selection change. Dashboard only. Docs: D-135, ROADMAP.md. Changeset added. No migration. No existing test changed.
**Decisions:** D-135 (Proposed).
**Checked:** see the PR. New tests: `lib/agent-position.test.ts` (6) and 5 cases in `pages/agent-block-count.test.ts`. Mutation checks: 16 changes. Survivors: the four lines in `post-editor.tsx` that keep the number up to date (create, update, selection change, passing it on), which run only in a real editor.
**Not done:** a look in a real browser.
**Status:** Complete

---

## Session 117: Next and previous agent part (branch `feat/next-previous-agent-part`)

**Date:** 2026-12-30
**Scope:** "go with next and previous buttons".
**Assumption:** the buttons go in the publish warning, next to "Show the first one", and go round at the ends (D-134).
**Done:** `showNeighbourAgentBlock` in `lib/agent-text.ts`; "Previous" and "Next" in the warning when there are 2 or more parts; the editor page runs them. Dashboard only. Docs: D-134, ROADMAP.md. Changeset added. No migration.
**Decisions:** D-134 (Proposed).
**Checked:** see the PR. New tests: `lib/agent-neighbour.test.ts` (13) and 4 cases in `pages/agent-block-count.test.ts`. Mutation checks: 21 changes. Survivors: the two click handlers in the warning and three lines in `post-editor.tsx` (which button calls which direction, and the dispatch), which run only in a real editor.
**Not done:** a look in a real browser; a "2 of 3" counter.
**Status:** Complete

---

## Session 116: Show the first agent part (branch `feat/show-first-agent-part`)

**Date:** 2026-12-29
**Scope:** "go with the link to the first agent part".
**Assumption:** a "link" is a button in the publish warning that selects the first agent part and scrolls to it (D-133).
**Done:** `agentBlockRanges` and `showFirstAgentBlock` in `lib/agent-text.ts`; the warning has "Show the first one" / "Show it"; the editor page runs it. Dashboard only. Docs: D-133, ROADMAP.md. Changeset added. No migration.
**Decisions:** D-133 (Proposed).
**Checked:** see the PR. New tests: `lib/agent-show-first.test.ts` (9) and 4 cases in `pages/agent-block-count.test.ts`. Mutation checks: 15 changes. Survivors: the click handler in the warning, and the three lines in `post-editor.tsx` (dispatch, focus, call), which run only in a real editor.
**Not done:** a look in a real browser; next and previous buttons.
**Status:** Complete

---

## Session 115: Delete one item for good (branch `feat/delete-one-for-good`)

**Date:** 2026-12-29
**Scope:** "go with deleting one item for good".
**Assumption:** all three trash lists get it (packs, letters, posts), like the "Empty the trash" buttons (D-132).
**Done:** `deleteResearchPackForGood`, `deleteLetterForGood`, `deletePostForGood` in core. Routes `POST .../{id}/purge` on research, newsletter-drafts and posts. Dashboard: `DeleteForGood` on each row. Docs: D-132, API.md, ROADMAP.md. Changeset added. No migration.
**Decisions:** D-132 (Proposed).
**Checked:** see the PR. New tests: 3 Workers files, 1 approval file, 1 dashboard file. Mutation checks: 24 changes. Survivors: two "is it in the trash" lookups before the delete (the delete itself checks the same, so the result is the same), the role line for letters (the first check refuses the same people), and three lines that run only on a click: the 404-is-fine rule and the id passed to the call from the pack and post rows.
**Not done:** a look in a real browser.
**Status:** Complete

---

## Session 114: Count of agent parts in the publish warning (branch `feat/agent-block-count`)

**Date:** 2026-12-29
**Scope:** "go with a count of agent blocks".
**Assumption:** the offer was "a count of agent blocks, with a link to the first one". I built the count only and left the link out (D-131).
**Done:** `countAgentBlocks` replaces `hasAgentText`. The publish warning says "N parts ...". Dashboard only. Docs: D-131, ROADMAP.md. Changeset added. No migration.
**Decisions:** D-131 (Proposed).
**Checked:** see the PR. New tests: `lib/agent-block-count.test.ts` (6), `pages/agent-block-count.test.ts` (4). Mutation checks: 12 changes. Survivors: the "walk into text" line (the same result), and the two lines in `post-editor.tsx` (the count in state and the count handed to the line), which need a real editor.
**Not done:** a look in a real browser; the link to the first part.
**Status:** Complete

---

## Session 113: Empty the posts trash early (branch `feat/empty-posts-trash`)

**Date:** 2026-12-29
**Scope:** "go with emptying the posts trash early too".
**Done:** `emptyTrash` in `packages/core/src/trash.ts` (Owner or Editor, at most 100 a time, `post.emptied` in the activity log). Route `POST /api/v1/posts/trash/empty`. The Trash page uses the `EmptyTrash` component from D-129 (now also for posts). `EMPTY_TRASH_LIMIT` moved to `trash.ts` so the three emptiers share it. Docs: D-130, API.md, ROADMAP.md. Changeset added. No migration.
**Decisions:** D-130 (Proposed).
**Checked:** see the PR. New tests: Workers `posts-empty-trash.test.ts` (9), approval `empty-posts-trash-person-only.test.ts`, dashboard `trash-empty.test.ts`. Mutation checks: 15 changes. Survivors: the `actor.type !== "user"` check (the role check refuses the same people, and the approval test checks that the line exists), and the page reset after emptying (it runs only on a click).
**Not done:** a look in a real browser.
**Status:** Complete

---

## Session 112: Empty the trash early (branch `feat/empty-trash`)

**Date:** 2026-12-29
**Scope:** "go with a button to empty the trash".
**Assumption:** I offered it for "packs and letters", so the posts trash is not changed (D-129).
**Done:** `emptyResearchTrash` and `emptyLetterTrash` in core (person only, at most 100 a time, written to the activity log). Routes `POST /api/v1/research/trash/empty` and `POST /api/v1/newsletter-drafts/trash/empty`. Dashboard: `EmptyTrash` component under both lists, with a red question. Docs: D-129, API.md, SCREENS.md, ROADMAP.md. Changeset added. No migration.
**Decisions:** D-129 (Proposed).
**Checked:** see the PR. New tests: 2 Workers files, 1 approval file, 3 dashboard files. Mutation checks: 24 changes. Caught: all that change behaviour. Survivors: the second `actor.type !== "user"` / role check in core (the first check already refuses the same people, and the approval test checks that both lines exist), and the `deleted_at is not null` in the delete itself (it guards a click race that one test run cannot make).
**Not done:** a look in a real browser; emptying the posts trash.
**Status:** Complete

---

## Session 111: Warning before publishing agent text (branch `feat/publish-agent-warning`)

**Date:** 2026-12-29
**Scope:** "go with the warning in the publish drawer".
**Assumption:** the drawer is not built, so the warning shows at the confirm and schedule steps in the editor bar (said in D-128).
**Done:** `AgentTextNote` has a `publishing` mode (box, text, `status` role, Accept button kept). `post-editor.tsx` turns it on while confirming or scheduling. New CSS token `--color-agent-tint`. Dashboard only. Docs: D-128, SCREENS.md, ROADMAP.md. Changeset added.
**Checked:** see the PR. Mutation checks: 7 changes, 4 caught. Survivors: the text colour class, and the two wiring lines in `post-editor.tsx` (`confirming`, `scheduling`), which need a real editor.
**Not done:** a look in a real browser; a count or link to the first agent block.
**Status:** Complete

---

## Session 110: Accept agent text (branch `feat/accept-agent-text`)

**Date:** 2026-12-29
**Scope:** "go with the accept button for agent text".
**Done:** `acceptAgentText` in `lib/agent-text.ts` and a new `AgentTextNote` (`pages/agent-text-note.tsx`) with the button "Accept agent text", used in the editor. Dashboard only: no API, route, database or migration change. Docs: D-127, SCREENS.md, ROADMAP.md. Changeset added.
**Decisions:** D-127 (Proposed).
**Checked:** see the PR. Mutation checks: 7 changes, 4 caught. Survivors: the click handler, the editor dispatch (both run only in a real editor or on a click), and the `agentCleared` flag (the result is the same without it).
**Not done:** a look in a real browser; accepting one block at a time; a warning in the Publish drawer.
**Status:** Complete

---

## Session 109: A teal bar on agent text (branch `feat/agent-text-bar`)

**Date:** 2026-12-29
**Scope:** "go with the teal bar on agent text".
**Done:** An `agent` text mark (`lib/agent-text.ts`) with an editor plugin that takes it off the blocks a person edits. Research facts and the Newsletter agent's letter carry the mark. Editor CSS draws the bar; a line over the text says what it means. No migration, no API or route change. Docs: D-126, SCREENS.md, API.md, ROADMAP.md. Changeset added.
**Decisions:** D-126 (Proposed). It replaces "needs a new block type" in D-115.
**Checked:** see the PR. New tests: `agent-text.test.ts` (13, real ProseMirror state with the real schema), mark tests for the facts and the letter, and `packages/editor/src/agent-mark.test.ts` (page, Markdown, text and email ignore the mark). Mutation checks: 19 changes. Caught: all that change behaviour. Survivors: the `docChanged` guard, `inclusive: false` and the loop flag (the result is the same without them), and the two lines in `post-editor.tsx` (the extension and the insert flag), which run only in a real editor.
**Not done:** a look in a real browser; an "Accept" button; marking text that a key wrote over the API.
**Status:** Complete

---

## Session 108: Recently deleted letters (branch `feat/letter-recently-deleted`)

**Date:** 2026-12-29
**Scope:** "go with a recently deleted list for letters".
**Done:** `GET /api/v1/newsletter-drafts/trash` and `POST /api/v1/newsletter-drafts/{id}/restore` (owner and editor, never a key). Core functions `listDeletedLetters` and `restoreNewsletterDraft` in `newsletter-delete.ts`. Dashboard: "Recently deleted letters" under "Earlier letters", with a Restore button. No migration. One existing test changed: the last case in `newsletter-trash.test.ts` expected 404 from the new restore route, so it now checks the restore works. Docs: D-125, API.md, SCREENS.md, ROADMAP.md. Changeset added.
**Decisions:** D-125 (Proposed).
**Checked:** see the PR. Mutation checks: 17 changes, 14 caught by the unit and Workers tests. The 3 survivors are click-only dashboard lines (list refresh after a delete or a restore, and the quiet 404 on restore): a server render cannot click.
**Not done:** a button to empty the trash early.
**Status:** Complete

---

## Session 107: Research facts at the cursor (branch `feat/facts-at-cursor`)

**Date:** 2026-12-29
**Scope:** "go with research facts at the cursor": put the facts where the writer is working, not at the end.
**Done:** `factsPosition` in `lib/editor.ts` picks the place. The editor sets a flag on focus. `post-editor.tsx` inserts after the top-level block that holds the cursor and scrolls to it, or at the end when the cursor was never placed. The drawer says where it will go and where it went. No API, database or migration change. Docs: D-124, SCREENS.md, ROADMAP.md. Changeset added.
**Decisions:** D-124 (Proposed). It replaces "at the end" in D-115.
**Checked:** see the PR. Mutation checks on `factsPosition`: 5 changes, all caught. The wiring in `post-editor.tsx` (the focus flag, the insert call) runs only in a real editor and has no test. I checked the block order once with a real Tiptap schema outside the test suite (cursor in a paragraph and in a list).
**Not done:** a browser test of the editor; adding one fact at a time.
**Status:** Complete

---

## Session 106: A trash for letters (branch `feat/letter-trash`)

**Date:** 2026-12-29
**Scope:** "go with a trash for letters": restoring a post brings its letter back.
**Done:** No migration. A letter is hidden while its post is in the trash. Deleting a letter now keeps the record, so restoring the post from the trash brings the letter and its lines back. The clock removes the letter record when it removes the post after 30 days. The Idempotency-Key is cleared on delete. New confirm text on the Newsletter screen. Docs: D-123, API.md, SCREENS.md, ROADMAP.md. Changeset added.
**Decisions:** D-123 (Proposed). It replaces "gone for good" in D-121.
**Checked:** see the PR. Mutation checks: 9 changes, 8 caught. The survivor is the Idempotency-Key lookup skipping a trashed post: the delete already clears the key, so the result is the same.
**Not done:** a "Recently deleted" list for letters on the Newsletter screen. A post deleted from the posts list keeps its key, so a retry with that key gives `409` (rare, noted in D-123).
**Status:** Complete

---

## Session 105: A trash for research packs (branch `feat/research-trash`)

**Date:** 2026-12-29
**Scope:** "go with a trash for research packs": 30 days to undo a delete.
**Done:** Migration 0035 adds `research_packs.deleted_at` and an index (additive). Delete is now a move to the trash. List, read and the Newsletter writing agent do not see a trashed pack. New `GET /api/v1/research/trash` and `POST /api/v1/research/{id}/restore` (owner and editor, never a key). New core file `research-trash.ts` (list, restore, purge). The 5-minute clock removes packs after 30 days. Dashboard: a "Recently deleted" list with Restore under "Earlier packs", and a new confirm text. Docs: D-122, API.md, SCREENS.md, ROADMAP.md. Changeset added.
**Decisions:** D-122 (Proposed). It replaces "no trash" in D-116.
**Checked:** biome, lint, typecheck 20/20, unit, Workers, db:check, licences, privacy, access, approval, dry-run build, test-integrity (see the PR). Mutation checks: 27 changes, all caught except two: the second check of `deleted_at is not null` in the purge (a safety net for a race that one test run cannot make), and the `actor.type` line in restore (the permission check above it already refuses a key). Two dashboard changes that only run on a click (refresh of the lists after a delete or restore, and the quiet 404 on restore) cannot be tested in a server render.
**Not done:** a real run with Exa and Workers AI; emptying the trash by hand; a trash for letters. Mridu: run `altpress update` (migration 0035) after the release.
**Status:** Complete

---

## Session 104: Delete a letter (branch `feat/delete-letter`)

**Date:** 2026-12-29
**Scope:** Let a person delete a letter from the Newsletter writing screen. Mridu chose to delete the letter and its draft post.
**Done:** `DELETE /api/v1/newsletter-drafts/{id}` (204). The letter record is deleted for good and the draft post goes to the trash. A live, scheduled or sent letter is refused with 409. The delete is in its own core file so the agent's files still have no delete (new approval test). "Delete this letter" with a confirm step on the screen. No migration. API.md, SCREENS.md and D-121.
**Decisions:** D-121 (Proposed).
**Not done:** a look in a real browser, click tests, a trash for letter records.
**Status:** Complete

---

## Session 103: Research pack in the Newsletter writing agent (branch `feat/newsletter-research`)

**Date:** 2026-12-29
**Scope:** Let a person add one research pack as an extra input for the Newsletter writing agent.
**Done:** Migration 0034 (one column on `newsletter_drafts`, additive). `researchPackId` in `POST /api/v1/newsletter-drafts` and in every draft answer. The prompt reads only the confirmed facts with source names, as untrusted text. A pack list on the Newsletter writing screen. API.md, SCREENS.md and D-120.
**Decisions:** D-120 (Proposed).
**Not done:** a look in a real browser, click tests, a real Workers AI run, more than one pack, source links in the letter.
**Status:** Complete

---

## Session 102: Email subject line and preview text (branch `feat/email-subject`)

**Date:** 2026-12-29
**Scope:** Put a subject line (and a preview text) in the email, so the Newsletter writing agent's lines can be used.
**Done:** Migration 0033 (two columns on `posts`, additive). `emailSubject` and `emailPreview` in the post API, the send job, the broadcast, the test email and the export. An "Email" section in the post settings drawer. "Use in the email" buttons on the Newsletter writing screen. API.md, SCREENS.md and D-119.
**Decisions:** D-119 (Proposed).
**Not done:** a look in a real browser, click tests (the Use button and the box saving), a real send with a subject line.
**Status:** Complete

---

## Session 101: Newsletter writing screen (branch `feat/newsletter-screen`)

**Date:** 2026-12-29
**Scope:** The dashboard page for the Newsletter writing agent built in D-117.
**Done:** `/agents/newsletter`: the post picker (at most 5), the note, "Write the letter", the letter with copy buttons for the 5 subject lines and 3 preview texts, and the list of earlier letters. New `lib/newsletter-writing.ts` and `pages/newsletter-writing.tsx` with tests. The Newsletter card on `/agents` links to it. `StatusChip` is now exported from `pages/posts.tsx`. SCREENS.md and D-118.
**Decisions:** D-118 (Proposed).
**Not done:** a look in a real browser, click tests, a real run against Workers AI, putting the lines into the email, picking research packs.
**Status:** Complete

---

## Session 100: Newsletter writing agent, first version (branch `feat/newsletter-agent`)

**Date:** 2026-12-29
**Scope:** The Newsletter writing agent as an API: a letter from 1 to 5 posts, saved as an agent-marked draft post with subject lines and preview texts.
**Done:** Migration 0032 (`posts.made_by_agent`, `newsletter_drafts`). Core: `saveNewsletterDraft`, read and list, `recentSentLetters`, and the "Agent draft" mark in the posts list. `packages/agents`: `runNewsletter`, `readLetterAnswer`, `buildLetterDoc`. Worker: `POST/GET /api/v1/newsletter-drafts`, `newsletterGuard`. New tests for each part and a new approval test. The table name was added to 4 existing test lists. `ndr_` added to CLAUDE.md. API.md, AI_AGENTS.md and D-117.
**Decisions:** D-117 (Proposed).
**Not done:** the dashboard screen, a voice guide, link and image checks, the test email, the Workflow with an approval step, picking research packs, a real run against Workers AI.
**Status:** Complete

---

## Session 99: Delete a research pack (branch `feat/delete-research-pack`)

**Date:** 2026-12-29
**Scope:** Let a person delete a research pack.
**Done:** `deleteResearchPack` in core, `DELETE /api/v1/research/{id}`, a "Delete this pack" button with a confirm step on the Research page, `researchApi.remove`. New tests: Workers (`research-delete.test.ts`), approval (`research-delete.test.ts`), dashboard (two files). API.md, SCREENS.md and D-116.
**Decisions:** D-116 (Proposed).
**Not done:** a look in a real browser, click tests, an undo or trash, deleting from the editor drawer, a real run against Exa and Workers AI.
**Status:** Complete

---

## Session 98: Research pack into a post (branch `feat/research-into-post`)

**Date:** 2026-12-28
**Scope:** Let the writer put a research pack into a post from the editor.
**Done:** A Research button in the editor opens a drawer with the earlier packs. Opening a pack shows an "Add facts to the post" button. It adds the confirmed facts as a bullet list with numbered source links, then a "Sources" heading and one line for each source, at the end of the text. New `packToNodes` in `lib/research.ts`, new `pages/research-drawer.tsx`, tests for both. No API or database change. SCREENS.md and D-115.
**Decisions:** D-115 (Proposed).
**Not done:** a look in a real browser, click tests (the drawer's open pack and Add button), the teal bar on agent text (needs a new block type), choosing single facts, delete a pack, a real run against Exa and Workers AI.
**Status:** Complete

---

## Session 97: Research screen (branch `feat/research-screen`)

**Date:** 2026-12-28
**Scope:** The dashboard page for the Research agent built in D-113.
**Done:** `/agents/research`: the Exa key card, the question box, the pack view and the list of earlier packs. New `lib/research.ts` and `pages/research.tsx` with tests. The Research card on `/agents` links to it. `call` in `settings-api.ts` now keeps headers a caller adds. SCREENS.md and D-114.
**Decisions:** D-114 (Proposed).
**Not done:** a look in a real browser, click tests, a real run against Exa and Workers AI, inserting a pack into a post, deleting a pack.
**Status:** Complete

---

## Session 96: Research agent, first version (branch `feat/research-agent`)

**Date:** 2026-12-28
**Scope:** The Research agent as an API: an Exa key, a run that searches and writes a pack with sources, and saved packs.
**Done:** Migration 0031 (`research_packs`). Core: `deleteSecret`, the Exa key helpers, pack save/read/list with the "no fact without a source" rule. `packages/agents`: `exaSearch` and `runResearch`. Worker: `GET/PUT/DELETE /api/v1/agents/search-key`, `POST/GET /api/v1/research`, `researchGuard`. New tests for each part, plus a new approval test (the agent package never reads a key). The table name was added to 5 existing test lists (`research_packs`). `rpk_` added to CLAUDE.md. API.md, AI_AGENTS.md and D-113.
**Decisions:** D-113 (Proposed).
**Not done:** a dashboard screen for the key and the packs, a real run against Exa and Workers AI, saved page copies, a Workflow, other search services. Mridu must read Exa's terms.
**Status:** Complete

---

## Session 95: Agents screen (branch `feat/agents-screen`)

**Date:** 2026-12-28
**Scope:** A dashboard screen for the agent budgets and switches built in D-111.
**Done:** `/agents` now shows both agents with state, spend, a progress bar, a budget box in dollars and a pause button, plus "Pause all agents" and a row of planned agents. New: `lib/agents.ts`, `pages/agents.tsx`, and tests for both (23 unit tests, new files). The "coming soon" stub is gone from `app.tsx`. No API, database or config change. SCREENS.md and D-112.
**Decisions:** D-112 (Proposed).
**Not done:** a look in a real browser (not possible here without a sign-in), clicking tests, "last run", the top-bar pause button, screen 17.
**Status:** Complete

---

## Session 94: Shared base for the helper agents (branch `feat/agent-base`)

**Date:** 2026-12-28
**Scope:** The Research agent was asked for. The docs say to build the shared base first, and Mridu chose: base only, Workers AI only, search service later.
**Done:** Migration 0030 (`agent_runs`, additive). Core: `agent-runs.ts` (controls, usage, start and close a run), action `agents.run` (owner and editor, never a key). `packages/agents`: `runModel`, the price table, the Workers AI provider and the answer reader. `AI` binding in the Worker config and in the setup command's config. Routes `GET` and `PATCH /api/v1/agents`. API.md, AI_AGENTS.md (price), ROADMAP, D-111. Tests in new files: 13 unit, 44 Workers, 5 access, 3 approval.
**Decisions:** D-111 (Proposed).
**Checked:** see the PR. One existing test helper changed: `apps/worker/test/migrate.ts` clears `agent_runs` between tests.
**Not done:** the Research agent, a dashboard screen for the caps, a search service (Mridu named Exa and Parallel; docs and prices to be read before choosing), the owner's own model key. Not run against real Workers AI: the answer shape of `gpt-oss-20b` is read in three shapes because the docs do not show it.
**Status:** Complete

---

## Session 93: `list_subscribers_count` MCP tool (branch `feat/mcp-subscriber-count`)

**Date:** 2026-12-28
**Scope:** Agent door: the one MCP tool in `docs/API.md` that could be built now.
**Done:** Action `subscribers.count` and its key rule (`subscribers:count`). `countSubscriberStatuses` in core. The tool `list_subscribers_count`. 5 Workers tests and 4 access tests, in new files. One hard-coded list of tool names in `mcp-labels.test.ts` got the new name. No migration.
**Decisions:** D-110 (Proposed).
**Not done:** `get_stats` (no analytics tables), counts by topic. Nothing in the agent door has been run against a real client (Claude or ChatGPT).
**Status:** Complete

---

## Session 92: Footer in the sign-up confirmation email (branch `feat/signup-footer`)

**Date:** 2026-12-28
**Scope:** The confirm email after the sign-up form gets a stop link, the postal address and the one-click headers.
**Done:** `requestSubscription` gives the person's `id`. The `/subscribe` route builds the footer, and leaves out a part that is not set up. 7 new Workers tests in a new file. D-109.
**Decisions:** D-109 (Proposed).
**Not done:** nothing planned.
**Status:** Complete

---

## Session 91: Pages in the sitemap (branch `feat/pages-in-sitemap`)

**Date:** 2026-12-28
**Scope:** Live pages (About, Contact) appear in `/sitemap.xml`.
**Done:** `listPublishedPageAddresses` in core, used by the sitemap route. 5 new Workers tests in a new file. Docs: API.md, D-106 line, D-108.
**Decisions:** D-108 (Proposed).
**Not done:** pages in `llms.txt` or the feed, a list or menu of pages on the reader site.
**Status:** Complete

---

## Session 90: Reminder email for people who did not click (branch `feat/invite-reminder`)

**Date:** 2026-12-28
**Scope:** One reminder, sent only when the owner presses a button, to imported people whose link ended without a click.
**Done:** Migration 0029 (`subscribers.reminded_at`). Core: `countRemindable`, `claimReminders`, `releaseReminder`. The first email now counts only people never asked. `sendInviteBatch` and the `SendInvites` Workflow take a `kind`. `GET /invites` has `reminders` and `run.kind`. `POST /invites/run` takes `{ kind }`. A second button on the card. 17 new Workers tests, 2 dashboard tests.
**Decisions:** D-107 (Proposed). It changes what "waiting" means for the first button.
**Not done:** a timer, a second reminder, editing the text.
**Status:** Complete

---

## Session 89: WordPress pages (branch `feat/wordpress-pages`)

**Date:** 2026-12-28
**Scope:** Import WordPress pages (About, Contact) as draft pages.
**Done:** The importer reads `page` items next to posts, with a `type`. The route takes `type: "post" | "page"` (additive, default `post`). `createDraft` and `importDraft` take `kind`. A page gets no tags or category. Its old address is kept as a redirect. The card counts "posts and pages", and the Posts list shows the word "Page". New tests in four new files. Existing tests changed on purpose: the importer and the real-style export test now see the page (see D-106).
**Decisions:** D-106 (Proposed).
**Not done:** pages in the sitemap, a menu for pages, page parents, editing the kind of a post, publishing pages from the editor (a page is published like a post).
**Status:** Complete

---

## Session 88: Sending queue for the confirmation emails (branch `feat/invite-queue`)

**Date:** 2026-12-26
**Scope:** Send the confirmation emails in the background, so the tab can close and big lists work.
**Done:** A `SendInvites` Workflow (50 people for each step, one run at a time). `POST /api/v1/invites/run` starts it and answers at once. `GET /invites` shows `live` and `run`. The run start and end are activity entries, so there is no new table. One shared `sendInviteBatch` for the single call and the run. The card polls while a run goes. The setup command's config writes the new Workflow. Tests, changeset.
**Decisions:** D-105 (Proposed).
**Not done:** a reminder email, a cancel button for a run, a count of "sent so far" inside a run.
**Status:** Complete

---

## Session 87: Postal address and stop link in the confirm email (branch `feat/invite-footer`)

**Date:** 2026-12-25
**Scope:** The confirmation email for imported people gets a postal address and an unsubscribe link.
**Done:** The email prints the postal address and a "stop" link, and sends `List-Unsubscribe` and `List-Unsubscribe-Post` headers (`EmailMessage` can now carry `headers`; the Resend adapter sends them). `GET` and `POST /unsubscribe/{code}` pages. `stopWaiting` in core. Signed code with no end date, used only for this. `POST /invites` is `409` until a postal address is saved. Tests, changeset.
**Decisions:** D-104 (Proposed). Resend's own unsubscribe link only works for contacts, and these people are not contacts yet, so the link is ours.
**Not done:** the footer in the sign-up confirm email, a reminder email.
**Status:** Complete

---

## Session 86: Confirmation email for imported people (branch `feat/confirm-imported`)

**Date:** 2026-12-24
**Scope:** The owner can send the confirm email to people who were imported and are waiting.
**Done:** `claimInvites`, `countWaitingInvites`, `releaseInvite`, `recordInvites` in `packages/core`. New action `subscribers.invite` (owner only). `GET` and `POST /api/v1/invites`. A card "Send confirmation emails" with the count on the button, progress and a stop button. New tests: core, route, failure path, access, the dashboard loop. Changeset.
**Decisions:** D-103 (Proposed). Mridu chose: a separate button with the count; everyone waiting from an import.
**Not done:** a queue for very big lists (the browser drives it, 10 at a time), a reminder email, the postal address footer in this email.
**Status:** Complete

---

## Session 85: Subscribers from a CSV file (branch `feat/csv-subscribers`)

**Date:** 2026-12-24
**Scope:** Import people from a plain CSV file as "waiting to confirm".
**Done:** `POST /api/v1/imports/subscribers` (same rules as the Substack route, source `csv`). `listCsvSubscribers` reads the file in the browser: finds the email column by name, takes a join day only when it is written like `2026-01-31`, accepts a file with one address on each line. A new card on the Import and export page. "Imported from a CSV file" label. Tests, changeset.
**Decisions:** D-102 (Proposed). Mridu also asked for a confirmation email for imported people. I split it out: it sends real mail, so it gets its own PR with its own approval step.
**Not done:** the confirmation email to waiting people (next PR).
**Status:** Complete

---

## Session 84: Substack subscribers (branch `feat/substack-subscribers`)

**Date:** 2026-12-24
**Scope:** People from a Substack list come in as "waiting to confirm".
**Done:** `importSubscribers` in `packages/core` (owner only, 1 to 100 people, never changes a person who is on the list, one activity entry with counts). `POST /api/v1/imports/substack/subscribers`. `listSubstackSubscribers` reads `email_list.*.csv` from the zip. A new card on the Import and export page. "Imported from Substack" label in the list. `normalizeEmail` is now shared with the sign-up. Tests, and a changeset.
**Decisions:** D-101 (Proposed). Mridu chose: load as waiting, no email yet.
**Checked:** see the PR.
**Not done:** the confirm email to imported people (needs the approval step and a slow queue), a CSV import for other sources, the Import helper agent.
**Status:** Complete

---

## Session 83: Keep original publish dates (branch `feat/keep-original-dates`)

**Date:** 2026-12-23
**Scope:** An imported post keeps the date it had on its old site when it goes live.
**Done:** Migration 0028: column `posts.original_published_at`. `importDraft` stores the date (only a real date from 1990 to now). `applyPublish` writes it as `publishedAt` (never in the future). `saveImportedDate` gives the date to drafts that an earlier import made. Both import routes and the dashboard send `publishedAt`. The posts API shows `originalPublishedAt`, read only. The editor shows a note on an imported draft. Changeset.
**Decisions:** D-100 (Proposed). D-099 updated.
**Checked:** see the PR.
**Not done:** a way to edit the date, a list of imported posts with no date, the writer's time zone.
**Status:** Complete

---

## Session 82: WordPress importer (branch `feat/wordpress-import`)

**Date:** 2026-12-23
**Scope:** Posts from a WordPress export file come in as drafts.
**Done:** A small XML reader in `packages/importers` that reads one `<item>` at a time (no big file in memory, no entities, no outside files). `listWordpress` and `wordpressPosts` read the export (WXR). A converter for classic WordPress text and the block editor. A route `POST /api/v1/imports/wordpress/posts` and `importWordpressPost`: picture copy from the old site only, tags, category (made if new), old address kept as a redirect (D-098). A new card on the Import and export page. A made-up fixture. Changeset.
**Decisions:** D-099 (Proposed). Mridu chose: pages are left out and listed; pictures only from the old site's own address.
**Checked:** see the PR.
**Not done:** WordPress pages, the REST API route, comments, a screen for redirects.
**Status:** Complete

---

## Session 81: Old-link redirects (branch `feat/old-link-redirects`)

**Date:** 2026-12-23
**Scope:** Old Substack links keep working after the move.
**Done:** Migration 0027: table `post_redirects`. The Substack import keeps `/p/{slug}` for each post (and adds it on a second run for posts imported before). `withOldLinks` in front of the reader pages: after a 404 on a GET or HEAD, a permanent redirect to the live post. Draft, scheduled and trashed posts stay 404. The import answer has a new `redirect` field. A note on the import card. Changeset.
**Decisions:** D-098 (Proposed).
**Checked:** see the PR.
**Not done:** a screen to see or edit redirects, a KV copy, redirects in the export zip, redirects for the WordPress import (that importer is not built).
**Status:** Complete

---

## Session 80: Import Substack posts (branch `feat/substack-import`)

**Date:** 2026-12-23
**Scope:** The Substack importer for posts, from the Phase 4 list. Posts only.
**Done:** `packages/importers`: a zip reader (no outside package), a CSV reader, an HTML to post-document cleaner, and the Substack export reader. `POST /api/v1/imports/substack/posts` (owner only): cleans the HTML, copies the pictures into storage from Substack's own hosts only, saves a draft with the old address as its slug. A second run adds nothing. A "Import from Substack" card on the Import and export page: pick the zip, see what is in it, import with a progress bar and a stop button. Action `imports.create` (owner only). A made-up export in `tests/fixtures` and tests in `tests/import`. No migration. Changeset.
**Decisions:** D-097 (Proposed). Mridu chose: copy pictures into our storage, and read the zip in the browser.
**Checked:** see the PR.
**Not done:** old-link redirects (next), Substack subscribers, WordPress, the original date, tags, cover picture, the Import helper agent. Not tried with a real Substack export.
**Status:** Complete

---

## Session 79: The nightly backup to R2 (branch `feat/nightly-backup`)

**Date:** 2026-12-23
**Scope:** The "daily copy of the database to your own storage" from the PRD.
**Done:** `runBackup`, started by the 5-minute clock from 21:00 UTC: one zip a night in R2 (`backups/YYYY-MM-DD.zip`) with the schema, a file for each table, and a manifest. The newest 14 are kept. Left out: sessions, magic links, sign-in provider tokens, the password hash and confirm-link hashes. `GET /api/v1/backups` and `GET /api/v1/backups/{date}` (owner only). A "Nightly backup" card on the Import and export page. Log entries `backup.created`, `backup.failed`, `backup.downloaded`. No migration. Changeset.
**Decisions:** D-096 (Proposed). Mridu chose the clock start and the dashboard card.
**Checked:** see the PR.
**Not done:** a restore command, a "Back up now" button, pictures in the backup, an alert when a backup fails. Not tried on a big database or on real R2 (the tests use the local one, which also holds parts to 5 MiB).
**Status:** Complete

---

## Session 78: Download the whole site as a zip (branch `feat/export-zip`)

**Date:** 2026-12-23
**Scope:** The full export: posts, pages, pictures, subscribers and topics in one zip, in open formats.
**Done:** `packages/exporter` zip writer (no dependency). `GET /api/v1/exports/site.zip` and `GET /api/v1/exports/summary` (owner only). The zip is built while it downloads. Import and export page in the dashboard. No migration. Changeset.
**Decisions:** D-095 (Proposed). Mridu chose the live zip over the stored background job, and posts, pictures, subscribers and topics only.
**Checked:** see the PR.
**Not done:** the background version with past exports, a zip in parts for huge sites, settings, analytics and HTML in the zip, the nightly backup. Not tried on a big real site or in a real browser download.
**Status:** Complete

---

## Session 77: Erase a reader and download the list (branch `feat/erase-export`)

**Date:** 2026-12-23
**Scope:** Erase one reader, and download the subscriber list. The full export zip is a later piece.
**Done:** `GET /api/v1/subscribers/export.csv` (owner only, 500 readers a page, formula-safe cells) and `DELETE /api/v1/subscribers/{id}` (owner only, Resend first, then the reader, their consent answers and a one-way stamp). `ResendAdmin.deleteContact`. Migration 0026 (`erased_emails`, additive). Subscribers page: "Download list (CSV)" button and an Erase action with a plain warning. Changeset.
**Decisions:** D-094 (Proposed).
**Checked:** see the PR.
**Not done:** a check of the stamp in an import (no import yet), bulk erase, the full export zip. The Resend delete-contact call is not tried against real Resend.
**Status:** Complete

---

## Session 76: The reader's preferences page (branch `feat/reader-preferences`)

**Date:** 2026-12-23
**Scope:** The page where a reader takes back (or gives) reading insights. It had to come before any personal tracking.
**Done:** `/preferences` and `/preferences/{code}` (a link mailed to a confirmed reader, signed with the fingerprint key, 60 minutes, at most 3 an hour). Wording version 2 with the promise. An "Email choices" link in every email footer, not counted as a click. `setReadingInsights` and the throttle in core. No migration. Tests: `preferences.test.ts` (19), `email-preferences.test.ts`, and the wording tests in `consent.test.ts` now lock both versions. Changeset: `create-altpress` patch.
**Decisions:** D-093 (Proposed).
**Checked:** see the PR.
**Not done:** erase, export, a re-ask for readers who agreed under version 1, topics on this page, any use of the answer.
**Status:** Complete

---

## Session 75: The reading-insights box (branch `feat/consent-box`)

**Date:** 2026-12-23
**Scope:** Mridu asked for the consent box. It is the first step toward counting opens.
**Done:** Migration 0025 (additive: `consents`). `packages/core/src/consent.ts`. The confirm page has an unticked box with versioned wording, and a tick is saved with the confirm in one batch. `readingInsights` on each reader in `GET /subscribers` and a line on the Subscribers page. Tests: `consent.test.ts` (13). The exact key list in `subscribers-list.test.ts` got the new field. The table lists in four test files got the new table. Changeset: `create-altpress` patch.
**Decisions:** D-092 (Proposed). The box is on the confirm page, not the first form, so nobody can tick it for another address.
**Checked:** see the PR.
**Not done:** withdrawal, erase, export, re-ask for old readers, and any use of the answer. Withdrawal must come before any personal tracking.
**Status:** Complete

---

## Session 74: Link clicks for each issue (branch `feat/opens-clicks`)

**Date:** 2026-12-23
**Scope:** Mridu asked for opens and clicks, counts for each issue only, with our own tracking and Resend's turned off.
**Done:** Migration 0024 (additive: `email_links`). `renderEmail` can send web links through `/e/c/{issue}/{n}` and returns the list. The send run saves the links before the broadcast. `GET /e/c/{issue}/{n}` counts the click and redirects. A scanner filter. `clicks` on each issue in `GET /issues`, a line on the Newsletter page, and a note on Email sending about Resend's click tracking. Tests: `email-tracking.test.ts`, `click-filter.test.ts`, `click-tracking.test.ts`, `issues-clicks.test.ts`. Table lists in four test files got the new table. Changeset: `create-altpress` patch.
**Decisions:** D-091 (Proposed). **Opens were not built:** the hard rules allow a pixel only for readers who consented, and one broadcast cannot differ per reader.
**Checked:** see the PR.
**Not done:** opens, per-link counts, per-reader tracking, the consent box, the trap link, the landing-page check.
**Status:** Complete

---

## Session 73: Topics (branch `feat/topics`)

**Date:** 2026-12-23
**Scope:** Mridu asked for topics: the smallest slice, and a topic is required to send.
**Done:** Migration 0023 (additive: `topics` table, `topic_id` on `issues` and `approval_requests`). `packages/email`: `createTopic`, `topicId` on broadcasts. `packages/core/src/topics.ts`. `GET` and `POST /api/v1/topics`. `topicId` on `POST /issues` and on the `request_send` tool (both optional, so older callers work). The send workflow passes the Resend topic to the broadcast. Dashboard: a Topics card in Email sending, and a topic line or list in the email panel. Seven existing send test files got one setup line each (`addTopic`), plus `resend-contact.test.ts` got a stub method, and table lists in four test files. New tests: `topics.test.ts`, `send-topic.test.ts`, `resend-topics.test.ts`, `lib/topics.test.ts`, and one test in `mcp-send.test.ts`. Changeset: `create-altpress` patch.
**Decisions:** D-090 (Proposed).
**Checked:** see the PR.
**Not done:** topics on the sign-up form, copying readers' topic choices back, edit and delete, a count in the subscriber list. Nothing was tried against real Resend.
**Status:** Complete

---

## Session 72: Deploy button research (branch `feat/deploy-button`)

**Date:** 2026-12-23
**Scope:** Mridu asked for a "Deploy to Cloudflare" button.
**Done:** Docs only. `docs/DEPLOYMENT.md` lists why the button cannot work yet. No code, no migration, no changeset.
**Decisions:** D-089 (Proposed). Mridu chose to keep the terminal path and document the gaps.
**Checked:** Cloudflare docs read for the button, `cf` projects and secrets. Nothing run on a real account.
**Not done:** the button, a root config, a finish page.
**Status:** Complete

---

## Session 71: Postal address in the email footer (branch `feat/postal-address`)

**Date:** 2026-12-23
**Scope:** Ask the owner for a postal address, print it in every email to readers, and require it before a send (D-088).
**Done:** setting `email.sender.postaladdress` with checks (1 to 5 lines), `loadPostalAddress`, `renderEmail` prints it, `POST /issues` is 409 until it is set, the send run checks it again, the test email shows it, a box on the Email sending page. No migration.
**Checked:** lint, typecheck, unit and Workers tests, mutation checks.
**Open:** Mridu to confirm "required" (stricter) or "warn only". Not legal advice. The text is not checked to be a real address. Not tried in a browser or against real Resend. Six existing test files got one setup line each (the address), so their sends still go through.

## Session 70: Limit on test emails (branch `feat/test-email-limit`)

**Date:** 2026-12-23
**Scope:** A person may send 10 test emails an hour (D-087).
**Done:** `assertUnderTestLimit` in `packages/core` (counts `issue.test_sent` in the activity log, so no table and no migration), `TestEmailLimitError`, `429 rate_limited` with `Retry-After` and a plain sentence on `POST /issues/test`. The panel already shows the API's sentence.
**Checked:** lint, typecheck, unit and Workers tests, mutation checks.
**Open:** The limit is a constant, not a setting (Mridu to say). The count is not exact for two calls at the same moment. Not tried in a browser or against real Resend. Postal address in the footer waits for Mridu.

## Session 69: Delivery numbers (branch `feat/delivery-numbers`)

**Date:** 2026-12-22
**Scope:** Show delivered, bounced and spam-complaint counts for each sent issue (D-086).
**Done:** `issues.broadcast_fingerprint` and the `issue_mail_events` table (migration 0022, additive), `recordMailEvent` in `packages/core`, the Resend webhook counts three events, `delivery` in `GET /issues`, one line on the Newsletter page. The send run saves the fingerprint with the broadcast ID.
**Checked:** lint, typecheck, unit and Workers tests, mutation checks.
**Open:** Not tried against real Resend (field names from its docs). An issue sent before this is not counted. Rows are not rolled up. Opens and clicks wait for our own pixel. A limit on test emails.

## Session 68: Sender domain check (branch `feat/domain-check`)

**Date:** 2026-12-22
**Scope:** Tell the writer, before a send, whether the sender address is on a domain Resend has verified (D-085).
**Done:** `checkSenderDomain` in `packages/core`, `GET /api/v1/issues/sender-check`, a line in the "Email to readers" panel. Advice only: it blocks nothing.
**Checked:** lint, typecheck, unit and Workers tests, mutation checks (all caught; "keys allowed" survives because the permission check already refuses keys).
**Open:** Not tried against real Resend or a browser. Status words other than `verified` come from the docs. Delivery numbers, a limit on test emails.

## Session 67: Cancel and try again (branch `feat/cancel-retry`)

**Date:** 2026-12-22
**Scope:** Cancel a scheduled send, and try a failed or cancelled send again (D-084).
**Done:** `cancelIssue` and `retryIssue` in `packages/core`, `POST /issues/{id}/cancel` and `/retry`, lock `cancel` and `reopen`, a try number on each issue (migration 0021, additive) so an old run cannot touch a new try, buttons on the Newsletter page with a confirm step. A scheduled send now says "Scheduled".
**Checked:** lint, typecheck, unit and Workers tests, about 30 mutation checks (all caught; two race guards survive on purpose).
**Open:** Not tried against real Resend, a real Durable Object or a browser. A cancelled run is not killed, it ends when it wakes. Delivery numbers, sender domain check, a limit on test emails.

## Session 66: The test email (branch `feat/test-email`)

**Date:** 2026-12-22
**Scope:** "Send a test to me" (D-083).
**Done:** `sendTestEmail` in `packages/core`, `POST /api/v1/issues/test`, a "Send a test to me" button in the Email to readers panel. Only an Owner or Editor, only to their own address, no approval, logged.
**Checked:** lint, typecheck, unit and Workers tests, 10 mutation checks (all caught).
**Open:** Not tried against real Resend or in a browser. No limit for each person. Delivery numbers, cancel and retry, sender domain check.

## Session 65: The request_send tool (branch `feat/send-tool`)

**Date:** 2026-12-22
**Scope:** Piece 5 of sending an issue (D-082). Delivery numbers split off to a later piece.
**Done:** MCP tool `request_send` (agent key with `send:request`; makes an approval request only). The key ring is passed in as a function. Docs and tests.
**Checked:** lint, typecheck, unit and Workers tests, mutation checks (one equal-result guard survives on purpose).
**Open:** Delivery numbers from the webhook. Cancel a scheduled send. Retry a failed issue. The test email.

## Session 64: Screens to email a post (branch `feat/issues-screen`)

**Date:** 2026-12-22
**Scope:** Piece 4 of 5 for sending an issue (D-081).
**Done:** The Newsletter page (list of issues with status icon and word, when, readers, failure sentence, looks again every 10 seconds while a send is open). An "Email to readers" panel in the editor for a live post (reader count, now or set time, a button that names the action and the count). `GET /issues` takes `postId`. Dashboard helpers with tests.
**Checked:** biome, lint, typecheck, unit and Workers tests, mutation checks on the helpers and the filter.
**Open:** Not looked at in a browser. No checked design for these two screens. No test email, topics, checks list, cancel or retry.

## Session 63: Sending the issue (branch `feat/send-issue`)

**Date:** 2026-12-22
**Scope:** Piece 3 of 5 for sending an issue (#66 email version, #67 issues and rules, both merged).
**Done:** `SendIssue` Workflow and `SendLock` object (D-080). `createResendBroadcasts` (create, send, status) in `packages/email`. Migration 0020 (broadcast ID encrypted, sent time, reader count, failure sentence). The routes start the run after a person queues or approves; the 5-minute clock starts a run for an issue that waited more than 10 minutes. `issues` answers now carry `sentAt`, `recipientCount`, `failure`. Both configs have the two new classes.
**Checked:** biome, lint, typecheck, unit and Workers tests, db:check, licences, privacy/access/approval, dry-run build, about 60 mutation checks (survivors got tests; a few guards are equal-result and are noted in the PR).
**Open:** Not tried against real Resend, the real Workflow engine or a real Durable Object. A failed issue cannot be tried again. A scheduled send cannot be cancelled. No screen yet. Sender domain check not built.

## Session 62: Issues and the rules to queue a send (branch `feat/issues`)

**Date:** 2026-12-22
**Scope:** Piece 2 of 5 for sending an issue (PR #66 was piece 1, merged).
**Done:** `issues` table (migration 0019). `sendIssue`, `listIssues`, `queueIssue` and `assertQueueable` in `packages/core`. `POST` and `GET /api/v1/issues`. Approving an `issues.send` request queues the issue. Editing or deleting a post closes its waiting send request. D-079.
**Checked:** biome, lint, typecheck, unit tests, 643 Workers tests (29 new), db:check, licences, privacy/access/approval, dry-run build, about 45 mutation checks (the survivors got new tests; two guards were equal-result and are noted in the PR).
**Open:** nothing is sent yet (next piece: `SendIssue` Workflow, `SendLock`, Resend calls). Sender domain check is not built. A table-list line was added to four existing test files (see D-079). Not tried on a real site.

## Session 61: Email version of a post (branch `feat/email-render`)

**Date:** 2026-12-22
**Scope:** Mridu said "go with your picks" for the plan to send an issue. This is piece 1 of 5: the email renderer.
**Done:** `renderEmail` and `UNSUBSCRIBE_PLACEHOLDER` in `packages/editor`. `renderHtml` takes an `origin` option. D-078. No migration, no changeset (nothing visible yet).
**Decisions:** D-078. Picks from the plan: no topics for now, our workflow sleeps until a scheduled time, a test send is offered but not required.
**Checked:** biome, lint, typecheck, unit and Workers tests (26 new editor tests), about 25 mutation checks (2 survived at first and got tests). Not opened in a real mail app.
**Open:** a postal address in the footer. A look at the email in Gmail, Apple Mail and Outlook. The plain text part drops links inside the post.

## Session 60: Subscriber list (branch `feat/subscriber-list`)

**Date:** 2026-12-22
**Scope:** Mridu said "go" for the subscriber list screen.
**Done:** Core `listSubscribers` and `countSubscribers`. `GET /api/v1/subscribers` and `/count`. The Subscribers screen with five tabs and counts. D-077. API.md. Changeset. No migration.
**Decisions:** D-077.
**Checked:** biome, lint, typecheck, unit and Workers tests (13 new Workers tests, 9 new dashboard tests), mutation checks (a few survived at first and got tests; one equal-result guard is left). Not looked at in a browser, so the layout is unchecked.
**Open:** The key scope `subscribers:count` alone cannot count yet (needs a matrix change). No search, no export, no remove, no topics column. The screen is built from the Claude Doc's text, and I have not compared it to its pictures.

## Session 59: Webhook secret screen (branch `feat/webhook-screen`)

**Date:** 2026-12-22
**Scope:** Mridu said "go" for the screen for the webhook secret.
**Done:** A card on Settings > Email sending: steps, the address to paste into Resend, the three events, status, masked secret, replace. `settingsApi.webhook`, `saveWebhook`, `webhookUrl`, `WEBHOOK_EVENTS`. D-076. Changeset. No API or database change.
**Decisions:** D-076.
**Checked:** biome, lint, typecheck, full unit and Workers tests, 6 mutation checks on the new code (one needed a second run because of formatting). Not looked at in a browser, so the layout is unchecked.
**Open:** The screen is not in the Claude Doc. The address shown comes from the browser's address, so it is right only when the owner opens the dashboard on the site's real address.

## Session 58: Resend webhook sync (branch `feat/resend-webhook`)

**Date:** 2026-12-22
**Scope:** Mridu said "go" for unsubscribe and bounce sync.
**Done:** `POST /webhooks/resend` with Svix signature check. `markSubscriberLeft`. Owner routes `GET` and `PUT /api/v1/settings/email/webhook` for the signing secret. D-075. API.md. Changeset. No migration.
**Decisions:** D-075 (applied in the request, no queue yet; secret by paste).
**Checked:** biome, lint, typecheck, unit and Workers tests (26 new), 22 mutation checks (5 survived at first and got tests). The signature check passes the example from the Svix documentation. Not tested with real Resend.
**Open:** a screen for the signing secret and the webhook steps (next PR). The first reason a reader left stays. No test calls the route with a real Resend payload.

## Session 57: Resend contact after confirm (branch `feat/resend-contact`)

**Date:** 2026-12-22
**Scope:** Mridu said "go, connect Resend and create the contact" after PR #61.
**Done:** `ResendAdmin.addContact`. `subscribers.resend_synced_at` (migration 0018). Core `listUnsyncedSubscribers`, `markSubscriberSynced`, `loadContactConfig`. `apps/worker/src/subscriber-sync.ts`, called after a confirm and from the 5-minute clock. D-074. Changeset.
**Decisions:** D-074 (no contact ID stored yet; clock is the retry).
**Checked:** biome, lint, typecheck, unit and Workers tests (14 new), 13 mutation checks (2 survived at first: one test strengthened, one redundant guard removed; one more is an equal-result change). Not tested against real Resend. The clock wiring in `worker.ts` has no test (the scheduled handler has none today).
**Open:** Resend's answer for a contact that already exists is not documented, so the 409 case is a guess. The "connect Resend" screen already existed (Email sending), so this piece only adds the contact step.

## Session 56: Turnstile keys screen (branch `feat/bot-check-screen`)

**Date:** 2026-12-22
**Scope:** Mridu said "go, build the Turnstile keys screen" after PR #60.
**Done:** A card "Bot check for the sign-up form" on Settings > Email sending: status, site key, masked secret key, replace keys, turn off. `settingsApi.botCheck`, `saveBotCheck`, `turnOffBotCheck`. D-073. Changeset. No API or database change.
**Decisions:** D-073 (a card, not a new menu entry).
**Checked:** biome, lint, typecheck, dashboard tests (4 new, 3 mutation checks), full unit and Workers tests, a dry-run deploy build. Not looked at in a browser, so the layout is unchecked.
**Open:** the screen is not in the Claude Doc; please look at it and say if it should move.

## Session 55: Turnstile bot check and sign-up limit (branch `feat/turnstile`)

**Date:** 2026-12-22
**Scope:** Mridu said "go, start the Turnstile bot check" after PR #59.
**Done:** `packages/core/src/bot-check.ts`. `PUT` and `DELETE /api/v1/settings/bot-check` and `botCheck` in `GET /settings`. A Turnstile step page on `POST /subscribe` when keys are saved. `SUBSCRIBE_LIMITER` (5 a minute) in both configs and `env.d.ts`. API.md, D-072, changeset. No migration.
**Decisions:** D-072.
**Checked:** biome, lint, typecheck, unit and Workers tests (new: 20 in `bot-check.test.ts`, 2 in `subscribe-limiter-config.test.ts`), 17 mutation checks (2 survived at first, tests added). Not tested with real Turnstile or in a browser.
**Open:** a dashboard screen to enter the keys (until then, the API). The setup command could make the widget on its own. `GET /settings` has a new field `botCheck` (additive).

## Session 54: Subscribe and confirm (branch `feat/subscribe-confirm`)

**Date:** 2026-12-22
**Scope:** Mridu asked me to start on what is left of the MVP while they test the deployed site. Phase 3 (newsletter) is the biggest gap, so this is its first piece.
**Done:** `subscribers` table (migration 0017, additive). Core `requestSubscription`, `confirmSubscription`, `releaseSubscriptionRequest`. Routes `POST /subscribe`, `GET` and `POST /confirm/{token}`. The sign-up form on the home page and post pages (when "Show the sign-up form" is on). Docs: API.md, D-071. Changeset.
**Decisions:** D-071.
**Checked:** biome, lint, typecheck, `test:workers` (546 tests, 16 new), build with a dry-run deploy. 12 mutation checks; one passed (a token shape check that did nothing), so I removed that check. Not tested in a browser or with real Resend.
**Test files changed:** the table lists in `auth.test.ts`, `core.test.ts`, `db.test.ts` and `migrate.ts` now include `subscribers`, and the expected table names in `db.test.ts` too.
**Next:** Turnstile and a per-reader limit, then connect Resend (create the contact after confirm), unsubscribe, subscriber list screen, send an issue.

## Session 53: Owner account on Windows (branch `fix/owner-query`)

**Date:** 2026-12-22
**Scope:** Setup run 7 deployed the site, then failed with `Invalid JSON in --batch` when it made the owner.
**Done:** The owner is made with two `d1 query --sql` calls with safe SQL strings (D-070). `sqlLiteral` and `inlineParams`. The SQL has no double quotes. Changeset (patch).
**Decisions:** D-070.
**Checked:** biome, lint, typecheck, unit tests, `db:check`, licence check, test-integrity. 5 mutation checks, all fail a test. The two statements ran in SQLite on the real migrated schema with a tricky name.
**Open:** The site `site7` is deployed but has no owner. It must be deleted in the Cloudflare dashboard, or the owner made by hand. Not run on a real Windows machine yet.


## Session 52: Setup checks names and cleans up (branch `fix/setup-robust`)

**Date:** 2026-12-22
**Scope:** The setup stopped on "KV namespace already exists" after an earlier failed run. Mridu asked to find all such problems at once.
**Done:** Name check before anything is created (database, KV, bucket, Worker). Removal of what the run made when it fails before the first deploy. Better hints. `cf deploy --dry-run` on the real config builds and lists all bindings. Changeset (patch).
**Decisions:** D-069.
**Checked:** biome, lint, typecheck, unit tests, `db:check`, licence check, test-integrity. 7 mutation checks, all fail a test. Not run on a real account.
**Open:** Windows quoting of the JSON owner query, the first-time workers.dev address on a new account, and whether `d1 delete` asks for a confirmation are not tested on a real system.


## Session 51: First deploy with secrets (branch `fix/first-deploy-secrets`)

**Date:** 2026-12-22
**Scope:** Mridu's fourth run got through sign-in, database, bucket, KV and migrations, then the deploy failed: `cannot inherit bindings: no previous version exists [10057]`.
**Done:** No migration, no API change, no new package. `setup.ts`: the secrets go to the deploy in a short-lived 0600 file (`--secrets-file`) in a system temp folder, removed in a `finally`. `cf.ts`: `failureReason` starts at the first "error" line. Docs: `DEPLOYMENT.md`, `SECURITY.md`, `secrets.ts` comment. Tests: `setup.test.ts` (file content, mode, removal after success and failure, two deploys), `spawn-plan.test.ts` (real error text). Changeset: `create-altpress` patch.
**Decisions:** D-068 (Proposed).
**Checked:** biome, typecheck, unit tests (71 in the package). 6 code breaks, all failed a test. Not run on a real Cloudflare account by me; the `--secrets-file` flag is from Cloudflare's docs.
**Not done:** the rest of the first real run (owner account, sign-in link). The Images binding or other deploy-time limits may still show up.
**Status:** Complete

---

## Session 50: Cloudflare sign-in check (branch `fix/cf-login`)

**Date:** 2026-12-22
**Scope:** The real error from Mridu's run: "No authentication token found". The setup had skipped the sign-in.
**Done:** No migration, no API change, no new package. `setup.ts`: new `isSignedIn` (reads the JSON answer of `cf whoami --json`), sign-in with `cf auth login`, a second check after it. Tests: `signed-in.test.ts` (new), `setup.test.ts` (default `whoami` answer is signed in; the sign-in test looks for `auth login` and the failed case), `failure-message.test.ts` (whoami answer). Changeset: `create-altpress` patch.
**Decisions:** D-067 (Proposed).
**Checked:** biome, typecheck, unit tests (68 in the package). 4 code breaks failed a test; a 5th showed one check was redundant and I removed it. Not run on a real signed-out Cloudflare account by me.
**Not done:** the rest of the first real run (database, bucket, KV, migrations, deploy, owner account).
**Status:** Complete

---

## Session 49: Show the real Cloudflare error (branch `fix/show-cf-errors`)

**Date:** 2026-12-22
**Scope:** Mridu's third Windows run got through install and sign-in, then "Creating the database" failed with a guessed reason.
**Done:** No migration, no API change, no new package. `cf.ts`: new `failureReason`; `spawnPlan` gives the Windows shell one line (no DEP0190 warning). `setup.ts` and `update.ts`: the failure message adds what the command said. New test file `failure-message.test.ts`; `spawn-plan.test.ts` updated. Changeset: `create-altpress` patch.
**Decisions:** D-066 (Proposed).
**Checked:** biome, typecheck, unit tests. 4 code breaks, all failed a test. The real cause of the database failure is still unknown until Mridu runs again.
**Not done:** the fix for the real database failure.
**Status:** Complete

---

## Session 48: Setup on Windows, part 2 (branch `fix/windows-spawn`)

**Date:** 2026-12-22
**Scope:** Mridu's second real run on Windows got past the download and failed at `spawn pnpm ENOENT`.
**Done:** No migration, no API change, no new package. `cf.ts`: new `spawnPlan` (shell on Windows, quoted arguments); `nodeRunner` uses it. New test file `spawn-plan.test.ts` (3 tests). Changeset: `create-altpress` patch.
**Decisions:** D-065 (Proposed).
**Checked:** biome, typecheck, unit tests (62 in the package). 3 code breaks, all failed a test. Not run on real Windows by me.
**Not done:** the rest of the first real run (Cloudflare sign-in, creating the resources, publishing). The Deploy to Cloudflare button idea (see chat) is not built. Note for Mridu: the failed run left files in `my-site3`; use a new folder name.
**Status:** Complete

---

## Session 47: Setup on Windows (branch `fix/windows-unpack`)

**Date:** 2026-12-22
**Scope:** Mridu ran the setup on Windows for the first time. It failed three times in a row. Fix what is wrong.
**Done:** No migration, no API change, no new package. `download.ts`: tar runs inside the target folder with short paths, and shows its own first error line. The "newest release" error carries the HTTP status. `cli.ts`: the final error handler adds the error cause. Changeset: `create-altpress` patch.
**Decisions:** D-064 (Proposed).
**Checked:** biome, lint, typecheck, unit tests (316), db:check, licence check. 2 code breaks (cwd removed, tar message removed), both failed a test. Not run on real Windows by me.
**Not done:** the rest of the first real run (Cloudflare sign-in, creating the resources, publishing). Expect more small fixes.
**Status:** Complete

---

## Session 46: Release workflow and first release guide (branch `ci/release-tags`)

**Date:** 2026-12-21
**Scope:** Mridu asked for a release to check. Chosen: release notes and a deploy guide, and fix the release workflow.
**Done:** No migration, no API change, no new package. `release.yml`: a "Tag the release" step and the version step now runs `scripts/changeset-version.mjs`. `.changeset/config.json` versions private packages. `.changeset/first-release.md` makes the first release `0.1.0`. `docs/DEPLOYMENT.md` has a guide for the owner: make the release, install it, check it.
**Decisions:** D-063 (Proposed).
**Checked:** see the PR. The tag step's shell was run with a fake `gh`. The version script was run on the real repo state, then reverted. Not run in GitHub Actions yet.
**Not done:** publishing to npm, a pre-release flow, a real run of setup on Cloudflare. **Test file changes:** none to existing tests. New file `scripts/changeset-version.test.mjs`. `release.yml` is a protected file: it needs the label `approved-test-change` (Mridu chose this change).
**Status:** Complete

---

## Session 45: Phase 2, PR 44: Cover picture on a new draft (branch `feat/cover-on-create`)

**Date:** 2026-12-21
**Scope:** Mridu asked for the cover picture after the update command: a cover on `POST /posts` and on `create_draft`.
**Done:** No migration, no new scope, no new package. `packages/core`: `createDraft` takes `coverMediaId`. `apps/worker` route body and `packages/mcp` `create_draft` take it too. `docs/API.md` updated.
**Decisions:** D-062 (Proposed).
**Checked:** see the PR. 5 code breaks, all ended in failing tests.
**Not done:** author on create (a key can never set it). **Test file changes:** none to existing tests. New file `apps/worker/test/cover-on-create.test.ts`.
**Status:** Complete

---

## Session 44: Phase 2, PR 43: The update command (branch `feat/update-command`)

**Date:** 2026-12-21
**Scope:** Mridu asked for the update command, then the cover picture. Scope chosen: a second command in `create-altpress`, replace app files and keep owner files, full flow with a yes before the publish.
**Done:** No migration, no new package, no API change. `packages/create-altpress/src/update.ts` (`runUpdate`, `compareVersions`, `installedVersion`, `parseConfig`), the `update` command in `cli.ts`, and setup now writes `.altpress-version`. `docs/DEPLOYMENT.md` updated.
**Decisions:** D-061 (Proposed).
**Checked:** see the PR. The real command was run with `--dry-run` and with a "no" answer on a made-up site folder. 14 code breaks, 2 passed at first (the limits of the notes range), fixed with a new test release.
**Not done:** a real run against Cloudflare and GitHub releases (no release exists yet), rollback, keeping edited files. **Test file changes:** none to existing tests. New file `packages/create-altpress/src/update.test.ts`.
**Status:** Complete

---

## Session 43: Phase 2, PR 42: Tags and category on MCP create_draft (branch `feat/mcp-create-draft-extras`)

**Date:** 2026-12-19
**Scope:** Mridu chose the MCP `create_draft` extras: tags, category and cover.
**Done:** No migration, no new scope, no new package, no core change. `packages/mcp`: `create_draft` takes `tags` and `categoryId`. `docs/API.md` updated. Cover is left out on purpose (see D-060): core `createDraft` and `POST /posts` have no cover field, so an agent uses `update_draft`.
**Decisions:** D-060 (Proposed).
**Checked:** see the PR. 6 code breaks, all ended in failing tests (one passed first, the schema length limit, so I added a schema check).
**Not done:** cover on `POST /posts` and `create_draft` together. **Test file changes:** none to existing tests. New file `apps/worker/test/mcp-create-draft.test.ts`.
**Status:** Complete

---

## Session 42: Phase 2, PR 41: Cover pictures in the MCP tools (branch `feat/mcp-cover-author`)

**Date:** 2026-12-19
**Scope:** Mridu chose MCP cover and author. The code showed that a key can never set the author (D-044), and that a key cannot list pictures without `media:write`. Mridu then chose "cover only, with a new media tool".
**Done:** No migration, no new package. `packages/mcp`: tool `list_media`, `coverMediaId` on `update_draft`, `cover` in post answers, and `media:write` added to `MCP_SCOPES`. `apps/worker/src/authorize.ts` words the new scope. `docs/API.md` updated.
**Decisions:** D-059 (Proposed).
**Checked:** see the PR. Real dev server over `/mcp` with a key: `list_media` listed a picture, `update_draft` set the cover. 8 code breaks, all ended in failing tests.
**Not done:** author tool (refused by rule), upload tool, a run with a real MCP client. **Test file changes:** two existing tests got one new name each: the scopes list in `oauth.test.ts` and the tool list in `mcp-labels.test.ts`. New file `apps/worker/test/mcp-cover.test.ts`.
**Status:** Complete

---

## Session 41: Phase 2, PR 40: Picture fall back (branch `feat/image-fallback`)

**Date:** 2026-12-19
**Scope:** Mridu chose the picture fall back: send the original when a smaller copy cannot be made.
**Done:** No migration, no new scope, no new package. `apps/worker/src/media-routes.ts`: `originalInstead` sends the original with `max-age=60` and keeps nothing. `docs/API.md` updated.
**Decisions:** D-058 (Proposed). It replaces the `502` rule of D-053.
**Checked:** see the PR. 6 code breaks, one passed at first (the `.catch` on the second read), so I added a test for a storage failure.
**Not done:** a switch to turn the fall back off. **Test file changes:** in `apps/worker/test/image-resize.test.ts` I changed two tests that expected `502` to expect the fall back, and added two tests. Mridu chose the behavior change; please look at the diff.
**Status:** Complete

---

## Session 40: Phase 2, PR 39: Posts list category filter (branch `feat/posts-label-filter`)

**Date:** 2026-12-19
**Scope:** Mridu chose the Posts list category filter, with `categoryId` on `POST /posts`.
**Done:** No migration, no new scope, no new package. `packages/core`: `listPosts` takes `category`, `createDraft` takes `categoryId`, `checkedCategoryName` takes a field name. `apps/worker`: the `category` query and `categoryId` body field. Dashboard: "Filter by category" box on the Posts page. `docs/API.md` updated.
**Decisions:** D-057 (Proposed).
**Checked:** see the PR. Browser check of the box (options, request URL, empty state, "Clear the search" resets it). 11 code breaks all ended in failing tests.
**Not done:** category column in the table, author filter, `categoryId` on MCP `create_draft`. **Test file changes:** none to existing tests. New files `apps/worker/test/post-label-filter.test.ts` and `packages/dashboard/src/lib/posts-filter.test.ts`.
**Status:** Complete

---

## Session 39: Phase 2, PR 38: Tags and categories in the MCP tools (branch `feat/mcp-tags-categories`)

**Date:** 2026-12-19
**Scope:** Mridu chose MCP tools for tags and categories.
**Done:** No migration, no new scope, no new package. `packages/mcp`: tools `list_tags` and `list_categories` (`posts:read`), and `update_draft` takes `tags` and `categoryId`. Post answers in the tools have `tags` and `category`. `docs/API.md` MCP table updated.
**Decisions:** D-056 (Proposed). A key cannot make, rename or delete a label.
**Checked:** biome, lint, typecheck, unit 287, workers 493, access 19, approval 62, `db:check`, licence check, build. Real dev server over `/mcp` with a key: the tools listed the category, `update_draft` set two tags and the category, `list_tags` showed them, and `rename_tag` was "not found". 10 code breaks: 1 passed at first (the 5-tag limit in the tool's schema, which core also checks), so I added a test that reads the schema.
**Not done:** a tool to make a category, cover and author tools, tags on `create_draft`, a run with a real MCP client. **Test file changes:** none to existing tests. One old test title still says "six tools" (see D-056).
**Status:** Complete

---

## Session 38: Phase 2, PR 37: Tags and categories screen (branch `feat/tags-categories-screen`)

**Date:** 2026-12-19
**Scope:** Mridu chose a dashboard screen for tags and categories.
**Done:** No migration, no API change. `packages/dashboard`: `lib/labels.ts` (the API calls, `canManageLabels`, `checkRename`, `deleteWarning`), `pages/labels.tsx` (two cards, rename in the row, a check before delete, loading, empty and error states, read only for an Author), the route `/settings/labels` and a "Tags and categories" item in the Settings menu. Screen 28 in `docs/SCREENS.md` (proposed).
**Decisions:** D-055 (Proposed). The Settings menu in the Claude Doc has no item for this screen.
**Checked:** biome, lint, typecheck, unit 287, workers 478, access 19, approval 62, `db:check`, licence check, build. In a real browser (with fake API answers): the list, rename with the address hint, the server conflict message, an empty name, the PATCH and DELETE calls, an Author with no buttons, empty and error states, light and dark. That check found one bug: an old server error stayed on screen after the text changed, next to a new message. I fixed it. 9 code breaks: 1 hit a comment, not the code, and I ran it again on the real line. All others ended in a failing test.
**Not done:** making labels in this screen, merging, search, sorting, a picture in the Claude Doc. **Test file changes:** none, only a new test file.
**Status:** Complete

---

## Session 37: Phase 2, PR 36: Rate limit on search (branch `feat/search-rate-limit`)

**Date:** 2026-12-19
**Scope:** Mridu chose: count each reader by a daily hash of the IP (never the IP), 20 searches a minute, add the binding to the setup command, and let the search through if the limiter fails.
**Done:** No migration. `apps/worker/src/search-limit.ts` (`limitSearch`), called from the Worker entry for `/search`. A search with words in it is counted per reader per day with a key from the fingerprint key, the date and the IP. Over the limit it gives a `429` page with `Retry-After: 60`. `SEARCH_LIMITER: bindings.rateLimit(...)` in `cloudflare.config.ts` and in the setup command's config (`rateLimitNamespace` makes a number from the site name).
**Decisions:** D-054 (Proposed).
**Checked:** biome, lint, typecheck, unit 275, workers 478, access 19, approval 62, `db:check`, licence check, build. `test:privacy` has no test files yet. Real dev server: 20 searches passed, the next ones got `429` with `Retry-After: 60`, another reader and the empty search page were fine, and the dev log held no address. The first dev run failed open because there was no `.dev.vars` (no fingerprint key), which showed the fail open works. 15 code breaks: all ended in a failing test (one try used a wrong pattern, I ran it again).
**Not done:** limits for `/subscribe`, sign-in and the API, a run on a real Cloudflare account. **Test file changes (additions only):** new tests in `config-parity.test.ts`.
**Status:** Complete

---

## Session 36: Phase 2, PR 35: Image resizing (branch `feat/image-resizing`)

**Date:** 2026-12-19
**Scope:** Mridu chose resize on request with the Images binding, fixed widths, and `srcset` on post pages. Not chosen: a fall back to the original, and the setup command (the binding went into both configs anyway, or the feature could not work).
**Done:** No migration. `GET /media/{id}?w=400|800|1200|1600` makes a WebP copy with the Images binding (`scale-down`, never bigger), keeps it in the Worker cache and sends it with a one-year `cache-control`. Other widths are `400`. A failure is `502` and nothing is kept. `/media` is on the edge cache's never-cache list. `packages/editor`: `IMAGE_WIDTHS`, `IMAGE_SIZES`, `imageSrcset`, and `renderHtml(doc, { responsive: true })`. The post page uses it for the body and the cover. `IMAGES: bindings.images()` in `cloudflare.config.ts` and in the setup command's config.
**Decisions:** D-053 (Proposed). No fall back to the original on failure.
**Checked:** biome, lint, typecheck, unit 271, workers 463, access 19, approval 62, `db:check`, licence check, build. Real dev server with the local Images simulator: 400 and 800 gave 400x240 and 800x480 from a 1000x600 picture, 1200 and 1600 stayed 1000x600, a bad width was `400`, the second request was a cache hit, the post page had `srcset` on the cover and the body, RSS and Markdown kept the original. 12 code breaks: 1 passed at first (a `null` check that did nothing), so I deleted that line.
**Not done:** fall back to the original, resizing at upload, AVIF, a run on a real Cloudflare account (the real Images service). **Test file changes (additions only):** one new test in `edge-cache.test.ts` and one in `config-parity.test.ts`.
**Status:** Complete

---

## Session 35: Phase 2, PR 34: Tag and category follow-ups (branch `feat/tag-category-follow-ups`)

**Date:** 2026-12-18
**Scope:** Mridu chose rename, delete, and the sitemap and `llms.txt` (not the Posts list filter, not `categoryId` on create). Delete acts at once, with no approval (Mridu's choice).
**Done:** Migration 0016 (additive, `term_redirects`). `packages/core`: `labels.ts` (`renameTag`, `renameCategory`, `deleteTag`, `deleteCategory`, `findRenamedSlug`, `listPublicTerms`). Worker: `PATCH` and `DELETE` on `/api/v1/tags/{id}` and `/api/v1/categories/{id}`, the old tag and category addresses redirect (`302`), the sitemap and `llms.txt` list the tag and category pages. No dashboard change. No new package. D-052. `docs/API.md` updated.
**Decisions:** D-052 (Proposed). The address follows the name. Delete is not through the approval gate (only the label goes).
**Checked:** biome, lint, typecheck, unit, workers, access, approval, `db:check`, licence check, build. Real dev server: redirects, 404 for labels that only a draft has, the sitemap and `llms.txt`. 16 code breaks: 3 passed at first and all 3 were extra code. I deleted it (the pre-check that the database's unique rule already does twice, and a redirect clean-up the shadow rule covers). The catch for the unique rule is then caught by a test.
**Not done:** a dashboard screen for tags and categories, a Posts list filter, `categoryId` on create, MCP tools, a run on a real Cloudflare account. **Test file changes (additions only):** `term_redirects` in the table lists (see D-052).
**Status:** Complete

---

## Session 34: Phase 2, PR 33: Team settings (branch `feat/team-settings`)

**Date:** 2026-12-18
**Scope:** Mridu chose "Team settings": the Owner adds a person with an email and a role, changes a role, and removes a person (role set to reader, sessions ended, nothing deleted).
**Done:** No migration. `packages/core`: `team.ts` (`listTeam`, `addTeamMember`, `changeTeamRole`, `removeTeamMember`). Worker: `GET`, `POST`, `PATCH /:id`, `DELETE /:id` at `/api/v1/team` (Owner only, never a key). Dashboard: the Team page in Settings (list, add form, role box, remove with a check). No new package. D-051. `docs/API.md` and `docs/SCREENS.md` (screen 27, proposed) updated.
**Decisions:** D-051 (Proposed). One Owner, and the Owner role cannot be given or changed. Removing is not a delete.
**Checked:** biome, lint, typecheck, unit, workers, access, approval, `db:check`, licence check, build. Real dev server (anonymous and key get 401 on every method) and a browser check of the page. 14 code breaks: 3 passed at first. One was a missing test that calls `packages/core` without the route (added). One was a self-change check that the Owner check already covers, so I deleted the check. One pattern missed after biome changed the text, and passed on the retry.
**Not done:** an invite email, a second Owner, a screen of removed people, the access matrix rows (`tests/access` is a protected file), a run on a real Cloudflare account.
**Status:** Complete

---

## Session 33: Phase 2, PR 32: Categories (branch `feat/categories`)

**Date:** 2026-12-18
**Scope:** Mridu chose "Categories in the drawer": one category for each post, only Owner and Editor make them, and the drawer, the API and the reader page are built.
**Done:** Migration 0015 (additive: `categories`, `posts.category_id`). `packages/core`: `categories.ts` (name check, list, create), category on every post summary and on the public summary, a `category` filter for the reader list. Worker: `GET` and `POST /api/v1/categories`, `categoryId` on `PATCH /posts/{id}`, `/category/{slug}` page, a category link on the post page, a `category` element in the feed. Dashboard: a Category box in the Settings drawer. No new package. D-050. `docs/API.md` and the `cat_` prefix in CLAUDE.md updated.
**Decisions:** D-050 (Proposed).
**Checked:** biome, lint, typecheck, unit, workers, access, approval, `db:check`, licence check, build. 11 code breaks: 2 passed at first (drafts counted in the live count, and the ID format check). I fixed the draft gap with a better test. The ID format check is an equal-effect break: a bad ID is refused either way.
**Not done:** rename and delete, a categories screen, sitemap, `.md`, `llms.txt`, search, MCP tools, `categoryId` on create. **Test file changes (additions only):** see D-050.
**Status:** Complete

---

## Session 32: Phase 2, PR 31: Fix the setup config gap (branch `fix/setup-config-gap`)

**Date:** 2026-12-18
**Scope:** Mridu chose "Fix the setup config gap".
**Done:** `renderConfig` now writes the `PublishWorkflow` export (named per site) and the 5-minute cron trigger. New test file `config-parity.test.ts` compares it with `apps/worker/cloudflare.config.ts`. No migration, no API change, no new package. D-049. `docs/ROADMAP.md` unchanged.
**Decisions:** D-049 (Proposed). The Workflow name is per site so two sites in one account do not clash.
**Checked:** biome, lint, typecheck, unit, workers, access, approval, `db:check`, licence check, build. 5 code breaks, all caught.
**Not done:** a real run on Cloudflare (the Workflow and the clock are still untested on a real account).
**Status:** Complete

---

## Session 31: Phase 2, PR 30: Site search (branch `feat/site-search`)

**Date:** 2026-12-18
**Scope:** Mridu chose "Site search" (readers search the posts on the site, with FTS5).
**Done:** Migration 0014 (additive, an FTS5 table `post_search`, written by hand). `packages/core`: `search.ts` (query cleaning, the index text, `syncPostSearch`, `keepSearchFresh`, `healSearch`), `searchPublishedPosts` in `public-posts.ts`, hooks in publish, edit, take down and delete, `search` is a reserved address. Worker: `runClock` also runs `healSearch`, `/search` is never edge-cached, a search box in every reader page, the `/search` page, `snippetParts`. No dashboard change. No new package. D-048. `docs/API.md`, `docs/ARCHITECTURE.md` and `docs/ROADMAP.md` updated.
**Decisions:** D-048 (Proposed). The index holds live posts only and is repaired by the clock. The query is cleaned to letters and numbers, so FTS5 syntax cannot get in.
**Checked:** biome, `pnpm lint`, `pnpm typecheck`, `pnpm test` (244), `pnpm test:workers` (380), `test:access` (19), `test:approval` (62), `db:check` (15 migrations), licence check, `cf build`. Real dev server: the migration through the real tool, results, escaped text and query, a hostile query, `no-store`. Screenshots (light, dark, phone). 20 code breaks: 1 passed at first (healing a post that is deleted but marked published), I added a test, and then it failed as it should. The tests also found 2 bugs while I wrote them (Hindi vowel signs split a word, and half of a changed word form does not match).
**Not done:** search-as-you-type, tag filter, a second page of results, a rate limit on `/search`, a public API route, a run on Cloudflare's network. **Test file changes (additions only):** `post_search` in the table lists of `migrate.ts`, `auth.test.ts`, `core.test.ts`, `db.test.ts`, and six table names in the expected list in `db.test.ts`. Please confirm (see D-048).
**Status:** Complete

---

## Session 30: Phase 2, PR 29: Media library (branch `feat/media-library`)

**Date:** 2026-12-18
**Scope:** Mridu chose "Media library screen". Mridu also said the 30-day purge from PR 32 may stay as the clock's job.
**Done:** No migration. `packages/core`: `listMedia` (media.ts), `cursor.ts` (the cursor helpers moved out of `posts.ts`). Worker: `GET /api/v1/media`. Dashboard: a Media page (grid, add pictures, show more, empty, loading and error states), a "Media" link in the sidebar, and a "Your pictures" picker in the cover box of the Settings drawer. No new package. D-047. `docs/API.md`, `docs/SCREENS.md` (screen 26, proposed) and `docs/ROADMAP.md` updated.
**Decisions:** D-047 (Proposed). It uses the upload permission, so no new access rule.
**Checked:** biome, `pnpm lint`, `pnpm typecheck`, `pnpm test` (244), `pnpm test:workers` (343), `test:access` (19), `test:approval` (62), `db:check`, licence check, `cf build`. Browser check with a fake API (grid, show more, add two pictures, a text file refused, empty and error states, the picker sets the cover and marks the current one). Real dev server: list, upload with a key, list again, file served, `401` with no sign-in, `400` for a bad limit. 13 code breaks: 5 passed at first, I added tests, and then all failed a test.
**Not done:** delete, search, alt text, copy link, resizing. Mridu has not seen a design for the Media screen. **Test file changes:** none to existing tests. New files only: `apps/worker/test/media-list.test.ts`, `packages/dashboard/src/lib/library.test.ts`.
**Status:** Complete

---

## Session 29: Phase 2, PR 28: Trash, restore and purge (branch `feat/trash-restore`)

**Date:** 2026-12-18
**Scope:** Mridu chose "Trash and restore". Deleted posts stay 30 days, can be restored, and are removed for good after that.
**Done:** No migration (the `deletedAt` column already existed). `packages/core`: `listTrash`, `restorePost` (in `posts.ts`), `purgeTrash` and `TRASH_DAYS` (new `trash.ts`). `isNotNull` exported from `packages/db`. Worker: `GET /api/v1/posts/trash`, `POST /api/v1/posts/{id}/restore`, and `runClock` (new `clock.ts`) that the 5-minute cron now calls: `publishDue`, then `purgeTrash`. Dashboard: a Trash button and a Trash view in Posts (Restore, days left, empty, loading and error states), a note in the delete confirm, words for `post.restored` and `post.purged` in the activity log. No new package. D-046. `docs/API.md` and `docs/ROADMAP.md` updated.
**Decisions:** D-046 (Proposed). A restored post is always a draft. The purge runs as the system.
**Checked:** biome, `pnpm lint`, `pnpm typecheck`, `pnpm test` (240), `pnpm test:workers` (335), `test:access` (19), `test:approval` (62), `db:check`, licence check, `cf build`. Browser check of the Trash view with a fake API (delete note, list, refusal keeps the rows, restore message, empty state, back to posts). Real dev server: both routes `401` with no sign-in, `403` with a key (so `/trash` is not caught by `/:id`). I broke the code 11 ways. 10 failed a test at once. The 11th (no second "still deleted" check in the purge delete) passed, so I added a race test, and then it failed as it should.
**Not done:** A button or route to delete for good before 30 days. A trash count in the Posts tabs. A run on Cloudflare's network (the cron purge has only run in tests). **Test file changes:** none to existing tests. New files only: `apps/worker/test/trash.test.ts`, `tests/approval/trash.test.ts`, `packages/dashboard/src/lib/trash.test.ts`.
**Status:** Complete

---

## Session 28: Phase 2, PR 27: SEO and metadata in the drawer (branch `feat/seo-metadata`)

**Date:** 2026-12-18
**Scope:** Mridu chose "SEO and metadata in the drawer": search title, search description, share image (the cover) and the address. Mridu approved changing one old test line and adding the `approved-test-change` label.
**Done:** Migration 0013 (`posts.seo_title`, `posts.seo_description`, additive). `packages/core`: `seoTitle`, `seoDescription` and `slug` in `updatePost` with checks (address rules, live post keeps its address, taken, reserved). Worker: fields in the post routes, `postHead` in `reader.ts` (title, description, share image), the post page and layout use them (`og:image`, `twitter:card`). Dashboard: an SEO section in the Settings drawer. No new package. D-045. `docs/API.md` updated.
**Decisions:** D-045 (Proposed).
**Checked:** typecheck (20), lint, `pnpm test`, `test:workers`, `test:access`, `test:approval`, `db:check`, licence check, `cf build`. Browser check of the SEO boxes (save on leaving, address clean-up, refusal going back, no request without a change, save on Escape, locked address for a live post). Real dev server: new `<title>`, description and share image tags, escaped, new address live, old address 404. I broke the code 10 ways. 9 failed a test. 1 (no early "taken" check) is an equal-effect change because the database refuses it too.
**Not done:** A search result preview, JSON-LD, old-link redirects for an address change, SEO for the home page and tag pages, a run on Cloudflare's network. **Test file changes:** one line in `edit-delete.test.ts` (approved), and additions in `reader.test.ts` and `home.test.ts` (see D-045).
**Status:** Complete

---

## Session 27: Phase 2, PR 26: Tags and the post settings drawer (branch `feat/tags`)

**Date:** 2026-12-18
**Scope:** Mridu chose "Tags", at most 5 on a post or newsletter, with the editor, the list and the reader pages. Staff and keys with `drafts:write` may make tags. While CI ran, Mridu asked for the tags to live in a Settings drawer in the editor, with cover picture and author too. I asked, and Mridu chose: drawer now with tags, cover and author. Categories and SEO come later.
**Done:** Migrations 0011 (`tags`, `post_tags`) and 0012 (`posts.cover_media_id`, `posts.author_id`), both additive. `packages/core`: `tags.ts` (names, limit, saving with the post, list, create), `tags` on every post, a `tag` filter, tags on the public posts. Worker: `GET` and `POST /api/v1/tags`, `tags` in the post routes, `/tag/{slug}` page, tag links on post pages, `category` in RSS. `GET /api/v1/authors`, cover and author on posts, cover and "By name" on the post page. Dashboard: a Settings drawer in the editor (tags, cover picture, author), Tags column and tag filter in Posts. No new package. D-044. `docs/API.md` updated.
**Decisions:** D-044 (Proposed).
**Checked:** typecheck (20), lint, `pnpm test`, `test:workers`, `test:access`, `test:approval`, `db:check`, licence check, `cf build`. Browser check of the editor tag box and the Posts list with a fake API. Real dev server: tagged drafts made with an agent key, a 6th tag refused, tag pages, post page links and RSS categories. I broke the code 10 ways (no limit, duplicates counted, old links kept, drafts counted, anyone may make or list tags, edit or create ignoring tags, the tag filter ignored in the post list and on the reader side). Every one failed a test. The drawer was checked in a browser with a fake API (open, focus, Escape, tab wrap, backdrop, save, refusal going back, kept after reopen). The real dev server set a cover with a key, refused a key setting the author, and showed the cover and "By Wren Writer" on the post page with no email. 9 more code breaks on cover and author: 8 failed a test, and 1 (skipping the ID shape check) is an equal-effect change, because the lookup refuses a made-up ID anyway.
**Not done:** Categories, SEO fields, a media library to pick an old picture as cover, `og:image` from the cover, rename and delete for tags, tag pages in the sitemap, tags in `/slug.md` and `llms.txt`, tag filter for the MCP tools (`search_posts`), a run on Cloudflare's network. **Test file changes:** table lists and field lists got the new names (see D-044).
**Status:** Complete

---

## Session 26: Phase 2, PR 25: Pictures in posts (branch `feat/images`)

**Date:** 2026-12-18
**Scope:** Mridu chose "Images": upload, editor and reader site, originals only (no resizing), no media library screen.
**Done:** Migration 0010 (`media` table, additive). `packages/core`: `image-info.ts` (reads size and type from bytes), `media.ts` (`uploadMedia`, limit setting), permission `media.upload`, more reserved post addresses. `packages/editor`: image node in the web and Markdown renderers (our own pictures only). Worker: `POST /api/v1/media` and `GET /media/{id}`. Dashboard: Picture node, button, drag and drop, paste, alt text box. No new package. D-043. `docs/API.md` updated.
**Decisions:** D-043 (Proposed).
**Checked:** typecheck (20), lint, `pnpm test` (210), `test:workers` (277), `test:access` (19), `test:approval` (59), `db:check`, licence check, `cf build`. Real dev server: a real PNG uploaded with an agent key, served back identical, 304 on its etag, SVG refused, no key refused. I broke the code 9 ways (no route size limit, no Content-Length need, no id check, stored type served, no R2 cleanup, no type check, no core size limit, wrong key scope, outside `src` allowed). Three passed at first because their test bodies failed for another reason. I made those tests send real pictures, and all 9 now fail a test.
**Not done:** Resizing (Images binding), a media library screen, delete, import copying pictures in, a run on real R2, a browser test of the editor's picture UI. **Test file changes:** table lists in four worker test files got `"media"` (see D-043).
**Status:** Complete

---

## Session 25: Phase 2, PR 24: Edge cache (branch `feat/edge-cache`)

**Date:** 2026-12-18
**Scope:** Mridu chose "Edge cache".
**Done:** `apps/worker/src/edge-cache.ts` (the page cache, in front of Astro), `packages/core/src/content-version.ts` (read and raise the version), bumps in publish, take down, edit, delete, settings saves and the clock job. No new package, no migration, no new table (the version is a row in `settings`). Tests: 12 for the cache (new file), 9 for the version (new file). D-042. `docs/API.md` and the roadmap updated.
**Decisions:** D-042 (Proposed). One test line in `core.test.ts` changed (see below).
**Checked:** typecheck (20), lint, `pnpm test` (191), `test:workers` (265), `test:access` (16), `test:approval` (59), `db:check`, licence check, `cf build`. Real dev server: first request miss, second hit, `/admin` and a 404 never cached, a junk query served from the same copy, and a taken-down post gone about 6 seconds after the version went up. I broke the code 10 ways (no bump on publish, take down, delete, settings; a bump on draft edits; no version in the key; caching a 404; cookie check; private prefix check; the query in the key). One passed at first (a page with a cookie: the runtime refuses to store it anyway), so I added a check on our own marking.
**Not done:** A run on Cloudflare's network. A per-page purge. Images (next gap). A test for the Astro pages themselves. **Test change:** `apps/worker/test/core.test.ts` "changes the same row on a second save" counted all rows in `settings`. It now counts the `site.name` row only, because the version row is there too.
**Status:** Complete

---

## Session 24: Phase 5, PR 23: OAuth for the MCP server (branch `feat/mcp-oauth`)

**Date:** 2026-12-18
**Scope:** Mridu chose "OAuth for /mcp".
**Done:** The OAuth provider in front of the Worker (`apps/worker/src/oauth.ts`), the `/authorize` consent page (`authorize.ts`), `authenticateKeyId` in `packages/core`, `MCP_SCOPES` in `packages/mcp`, an `OAUTH_KV` binding in the Worker config and in the config the setup command writes. `/mcp` now says where to sign in when a key is missing. Package `@cloudflare/workers-oauth-provider` 1.5.0 (approved earlier). Tests: 19 in workerd (new file `oauth.test.ts`), 1 assertion added in the setup tests. No migration, no new table. D-041. `docs/API.md` updated.
**Decisions:** D-041 (Proposed). A connected app is an agent key, so revoking the key ends the connection.
**Checked:** typecheck (20), lint, `pnpm test` (191), `test:workers` (244), `test:access` (16), `test:approval` (59), `db:check`, licence check, `cf build`. Create-altpress tests (28). Real dev server: discovery document, the `401` challenge with `resource_metadata`, `/authorize` signed out, home page still 200. I broke the code 6 ways (owner check off, no escaping, all scopes given, revoked keys still work, `ap_` keys sent to the provider, cancel treated as allow). Every one failed a test.
**Not done:** A real Claude or ChatGPT connection, and a run on a deployed site. A list of connected apps (they show as agent keys). Coming back to the consent page after sign-in. Remembered consent. The config the setup command writes still has no `PublishWorkflow` export or cron trigger from PR 21 (older gap, not touched here). The KV wording question in D-041.
**Status:** Complete

---

## Session 23: Phase 5, PR 22: MCP server (branch `feat/mcp-server`)

**Date:** 2026-12-18
**Scope:** Mridu chose the MCP server, sign-in by agent key first, the v2 MCP SDK, and `MIT-0` on the licence list.
**Done:** `packages/mcp` (six tools, `textToDoc`), the `/mcp` route in the Worker, packages `agents` and `@modelcontextprotocol/server`, `MIT-0` allowed. `docs/API.md` MCP section. Tests: 16 in workerd (new file `apps/worker/test/mcp.test.ts`), 4 unit (`text.test.ts`). No migration. No changeset (no released package changes yet).
**Decisions:** D-040 (Proposed).
**Checked:** typecheck (20), lint, `pnpm test` (191), `test:workers` (225), `test:access` (16), `test:approval` (59), `db:check`, licence check, `cf build` with `agents` bundled. Real dev server: `/mcp` answers `401` with no key and a wrong key. I broke the code 5 ways (text and content together, idempotency key dropped, time ignored, 401 turned into 200, Host check removed). The Host check test first passed with the check removed, because the library checks localhost by itself. I changed the test to use a real-looking site address.
**Not done:** OAuth sign-in and the consent screen (next PR). `list_subscribers_count`, `get_stats`, `request_send`. A real client was not connected. A separate test in `tests/approval` for MCP.
**Status:** Complete

---

## Session 22: Phase 2, PR 21: Sitemap, RSS, meta tags and scheduled posts (branch `feat/seo-and-scheduling`)

**Date:** 2026-12-18
**Scope:** Mridu chose "Sitemap, RSS and meta tags" and "Schedule posts" for this PR, and the MCP server for the next one. For scheduling Mridu chose a Workflow plus the cron, and a date and time box next to Publish.
**Done:** `/sitemap.xml`, `/rss.xml`, `/robots.txt` and richer meta tags on the reader site. `scheduledAt` on the publish route, `POST /posts/{id}/unschedule`, `publishDue`, `PublishWorkflow`, the 5-minute cron, and the Schedule box in the editor. Migration 0009 (one nullable column on `approval_requests`, additive). Tests: 6 reader (existing file), 8 worker routes (new), 16 approval (new). No new package. D-039. `docs/API.md` updated.
**Decisions:** D-039 (Proposed).
**Checked:** typecheck, lint, `pnpm test` (187), `test:workers` (209), `test:access` (16), `test:approval` (59), `db:check` (10 migration files), licence check, `cf build` (the build holds the Workflow and the cron). Real dev server: the three new addresses, valid XML, a post full of script and `]]>` text, drafts and scheduled posts left out, meta tags on the home page, a post and the not-found page. The editor was checked in Chromium with the API faked (light and dark: pick a time, past time blocked, scheduled, back to draft). I broke the code 10 ways (no status check in the clock job, no time check, no limit of a year, approval ignoring the time, request not keeping the time, scheduling skipped, workflow not started, XML not escaped, CDATA not split, year limit in the box). Two broke nothing at first (a status check that was redundant, and the CDATA split, which HTML escaping hides). I added a test for each.
**Not done:** A real Cloudflare Workflow run (only its steps were tested). The time on the Approvals screen in the reader's own zone. The Publish drawer. A test for the Astro pages and the editor page themselves.
**Status:** Complete

---

## Session 21: Phase 2, PR 20: Home screen (branch `feat/dashboard-home`)

**Date:** 2026-12-18
**Scope:** Mridu chose "Home page (dashboard)".
**Done:** The Home page in `packages/dashboard` (`pages/home.tsx`, `lib/home.ts`). Greeting, next-out line, four tiles, Needs you, Finish setting up, Recent activity. Words for five more activity actions in `lib/activity.ts`. 12 new unit tests (new file) and one added to the activity tests. No new package, no migration, no API change, no changeset. D-038.
**Decisions:** D-038 (Proposed). Tiles show posts and approvals only, because newsletter and analytics data do not exist. "Last send" is left out.
**Checked:** typecheck, lint, `pnpm test` (181), `test:workers` (194), `test:access` (16), `test:approval` (43), `db:check`, licence check, `cf build`. Looked at the page in Chromium with the API faked: full (light and dark), empty, failing, and no access to activity. I broke `lib/home.ts` 5 ways (order, row limit, greeting hour, key count, agent draft flag). The row-limit break first passed because the test used the constant itself. I made the test use the number 5 and it was caught.
**Not done:** Subscriber and reader numbers, charts, the "Last send" card, a theme step and an agents step in setup. An automated browser test for the page.
**Status:** Complete

---

## Session 20: Phase 2, PR 19: Reader site (branch `feat/reader-site`)

**Date:** 2026-12-18
**Scope:** Mridu chose "Reader site + published posts".
**Done:** Renderers in `packages/editor` (HTML, Markdown, plain text, excerpt, safe links). `listPublishedPosts` and `getPublishedPost` in `packages/core`. Pages `/`, `/{slug}`, `/{slug}.md` and `/llms.txt` with a strict Content Security Policy. Reserved slugs. Migration 0008 (one index, additive). 17 renderer tests (new file) and 9 worker tests (new file). No new package, no changeset. D-037. `docs/API.md` updated.
**Decisions:** D-037 (Proposed).
**Checked:** typecheck, lint, `pnpm test`, `test:workers`, `test:access`, `test:approval`, `db:check`, migration 0008 applies locally, licence check, `cf build` (numbers in the PR). I ran the real dev server on a local database with live, draft, scheduled and deleted posts and a post full of script text and bad links. I fetched each address with curl and in Chromium (light and dark). Drafts, scheduled and deleted posts answered 404, the bad link lost its link, script text showed as words. I broke the code 7 ways (deleted posts shown, drafts shown, no reserved slugs, `javascript:` links allowed, no escaping, caching on, no depth limit). All were caught. While checking I found two bugs by looking at the output: the accent colour was not applied (the `define:vars` style trick does not work with an inline style), and a blockquote with two paragraphs was split into two quotes in Markdown. Both fixed, and the second has a test.
**Not done:** The edge cache and content version. Images. Sitemap and RSS. The Column and Ledger layouts. The sign-up box. An automated test for the Astro pages.
**Status:** Complete

---

## Session 19: Phase 2 start, PR 18: The editor (branch `feat/editor`)

**Date:** 2026-12-18
**Scope:** Mridu chose "Editor (Tiptap)", approved the 4 Tiptap packages, and chose "Write, autosave, publish".
**Done:** The editor page at `/admin/posts/{id}` (title, subtitle, toolbar, text, autosave through `PATCH`, Publish with a confirm step). "New post" and "Write a post" start a draft and open it. Read-only mode for text the editor does not know. Packages added: `@tiptap/react`, `@tiptap/pm`, `@tiptap/starter-kit`, `@tiptap/extension-placeholder` (all MIT, 3.35.2). 5 unit tests in a new file `lib/editor.test.ts`. No migration, no API change, no changeset. D-036.
**Decisions:** D-036 (Proposed).
**Checked:** typecheck 20 of 20, lint, `pnpm test`, `test:workers`, `test:access`, `test:approval`, `db:check`, licence check, `cf build` (numbers in the PR). Chromium with the API faked: typing, toolbar, autosave, Publish, failed save (dark), read-only post, `<script>` text. I broke the helper code 3 ways and each failed a test. The page has no automated test. While checking, I found that a block the editor does not know would erase the whole text on the next save. That is why the read-only check exists (D-036).
**Not done:** Side panel, slash menu, images, embeds, Preview, Publish drawer, scheduling, agent teal bar, an automated browser test for the editor.
**Status:** Complete

---

## Session 18: Phase 1, PR 17: Edit and delete posts (branch `feat/edit-delete-posts`)

**Date:** 2026-12-18
**Scope:** Mridu chose "Edit and delete posts".
**Done:** `updatePost`, `deletePost` and `cancelWaiting` in `packages/core`. `PATCH /api/v1/posts/{id}` and `DELETE /posts/{id}`. An edit or a delete closes waiting publish requests for that post. A Delete button with a confirm step in the Posts list. 10 tests in a new file `tests/approval/edit-delete.test.ts`, 7 route tests in `apps/worker/test/edit-delete.test.ts`, 1 dashboard test. No migration, no new package, no changeset. D-035. `docs/API.md` updated.
**Decisions:** D-035 (Proposed). Question for Mridu: a key may edit only drafts that the same key made (narrower than the old "drafts only"). Is that right?
**Checked:** typecheck 20 of 20, lint, `pnpm test`, `test:workers`, `test:access`, `test:approval`, `db:check`, licence check, `cf build` (numbers in the PR). I opened the Posts page in Chromium (dark) and used the delete confirm step. I broke the code on purpose 6 ways. Five were caught at once. The sixth (closing requests for other posts too) passed, so I added a test and ran it again. It was caught.
**Not done:** The editor screen. The 30-day trash, restore and purge. Rows for the new routes in `tests/access/matrix.ts` (protected file). The MCP server.
**Status:** Complete

---

## Session 17: Phase 1, PR 16: Agent key door (branch `feat/agent-key-door`)

**Date:** 2026-12-18
**Scope:** Mridu chose "Agent key door".
**Done:** The route guard now accepts `Authorization: Bearer ap_…` on the posts routes (all methods) and on `GET /approvals`. Other routes still answer a key with `401`. A key with `publish:request` gets `202` from `POST /posts/{id}/publish`. 11 new tests in a new file, `apps/worker/test/key-door.test.ts`. No migration, no new package, no changeset. D-034. `docs/API.md` updated.
**Decisions:** D-034 (Proposed).
**Checked:** typecheck 20 of 20, lint, `pnpm test`, `test:workers`, `test:access`, `test:approval`, `db:check`, licence check, `cf build` (see the PR). I broke the guard on purpose 4 ways (a key may approve, keys on every route, a bad key falls back to the cookie, keys ignored). All were caught. The third one first passed because my test was missing, so I added a test and ran it again.
**Not done:** The MCP server. Rate limits per key. Rows for the key routes in `tests/access/matrix.ts` (protected file; needs Mridu to name the change). Questions from before are still open (D-028, D-032, D-033).
**Status:** Complete

---

## Session 16: Phase 1, PR 15: Publish a post (branch `feat/publish-post`)

**Date:** 2026-12-18
**Scope:** Mridu chose "Publish a post".
**Done:** `publishPost`, `unpublishPost`, `getPost` and `applyPublish` in `packages/core`. Approving a `posts.publish` request now makes the post live (once). Routes `GET /api/v1/posts/{id}`, `POST /posts/{id}/publish` and `/unpublish`. "Publish" and "Take down" in the Posts list with a confirm step. 14 tests in a new file `tests/approval/publish.test.ts`, 8 route tests in `apps/worker/test/publish.test.ts`, 1 dashboard test. No migration, no new package, no changeset. D-033. `docs/API.md` updated.
**Decisions:** D-033 (Proposed). Question for Mridu: "Take down" sets `delivery` back to `none`. Is that right?
**Checked:** typecheck 20 of 20, lint, `pnpm test` 146, `test:workers` 168, `test:access` 16, `test:approval` 33, `db:check`, licence check, `cf build`. I opened the Posts page in Chromium with the API faked (light and dark, the confirm step, and an error). I broke the code on purpose 4 ways (a key skips the gate, a rejected request also publishes, no "already live" check, unpublish open to everyone). All were caught.
**Not done:** A route that accepts an agent key (so the `202` answer is not reachable over HTTP yet). Scheduling. Cache and content version. The author-may-publish setting. Cancelling a waiting request when a post is edited (no edit route yet). Rows for the new routes in `tests/access/matrix.ts` (protected file; needs Mridu to name the change).
**Status:** Complete

---

## Session 15: Phase 1, PR 14: Approval gate and Approvals screen (branch `feat/approval-gate`)

**Date:** 2026-12-18
**Scope:** Mridu chose "Approval gate + Approvals screen".
**Done:** `approval_requests` table (migration 0007, additive), `gate`, `listApprovals` and `decideApproval` in `packages/core` (with a new `approvals.read` action and a `conflict` error code), `GET /api/v1/approvals` and `POST /:id/approve` and `/:id/reject` with a new `reviewerGuard`, the Approvals page, and a count badge in the side menu. 19 approval tests in a new file, `tests/approval/gate.test.ts`. No new package, no changeset. D-032. `docs/API.md` updated.
**Decisions:** D-032 (Proposed). Questions for Mridu: the order of the three buttons (`CLAUDE.md` and the picture differ).
**Checked:** typecheck 20 of 20, lint clean, `pnpm test` 145, `test:workers` 160, `test:access` 16, `test:approval` 19, `db:check`, licence check, migration 0007 applies locally, `cf build`. I opened the page in Chromium with the API faked (light, dark, empty, conflict, error), moved with J and K, approved with A and rejected with the button, and checked that script text from an agent shows as text. I broke the code on purpose 8 ways (a key runs at once, decide twice, a key decides, an expired request can be approved, a key sees others' requests, the route guard open, and two stronger versions where a second layer had hidden the break). All were caught.
**Not done:** Nothing calls `gate` yet (publish and send do not exist), so no request can be made from outside. Edit first. Amber "Needs approval". History of decided requests. Rows for the approvals routes in `tests/access/matrix.ts` (protected file; needs Mridu to name the change). A Playwright test for the page.
**Status:** Complete

---

## Session 14: Phase 1, PR 13: Activity log (branch `feat/activity-log`)

**Date:** 2026-12-17
**Scope:** Mridu chose "Approvals + Activity log". Only the Activity log was built. The Approvals screen needs an approval table and the approval gate, which do not exist yet.
**Done:** `listActivity` filters (who, kind, days) and actor names in `packages/core`, `GET /api/v1/activity` (owner only), and the Activity log page at `/admin/agents/activity` with a link from the Agents page. No migration, no new package, no changeset. D-031. `docs/API.md` updated.
**Decisions:** D-031 (Proposed).
**Checked:** typecheck 20 of 20, lint clean, `pnpm test` 138, `test:workers` 147, `test:access` 16, `test:approval` 1, `db:check`, licence check, `cf build`. I opened the page in Chromium with the API faked (light and dark), and clicked the filters and "Show older entries". I broke the code on purpose 5 ways (who filter ignored, time filter reversed, kind matches loosely, kind check removed, owner guard removed). Two did not fail at first (one edit did not apply, one data set was too weak), so I added a `keyboard.used` row and redid them; all 5 then failed as they should.
**Not done:** Approvals screen and its table and gate. Search, Export log, the one-year keep rule, agent costs, Blocked and Waiting results. A row for `/activity` in `tests/access/matrix.ts` (protected file; needs Mridu to name the change). A Playwright test for the page.
**Status:** Complete

---

## Session 13: Phase 1, PR 12: Posts table and Posts list (branch `feat/posts-table`)

**Date:** 2026-12-17
**Scope:** Mridu chose "Posts table + empty-state list".
**Done:** `posts` table (migration 0006, additive), `createDraft` and `listPosts` in `packages/core` (with a new `posts.read` action), `GET` and `POST /api/v1/posts` with a new `staffGuard`, `Idempotency-Key` on draft creation, and the Posts page (tabs with counts, search, table, paging, empty state). No new package, no changeset. D-030. `docs/API.md` updated.
**Decisions:** D-030 (Proposed).
**Checked:** typecheck 20 of 20, lint clean, `pnpm test` 133, `test:workers` 136, `test:access` 16, `test:approval` 1, `db:check`, licence check, migration 0006 applies locally, `cf build`. I opened the page in Chromium with the API faked (light and dark) and clicked tabs, search and paging. I broke the code on purpose 5 ways (author sees all posts, deleted posts shown, no idempotency lookup, reader allowed, search wildcards not escaped). Two of them first passed because a second safety net hid the break (the unique index, and the check in core), so I removed both layers and the tests then failed as they should.
**Not done:** The editor, so nothing in the UI makes a post yet. `GET /posts/{id}`, edit, publish, unpublish and delete. Tags, views and attention. Text search. Agent keys on the posts routes. Rows for the posts routes in `tests/access/matrix.ts` (protected file; needs Mridu to name the change). A Playwright test for the page.
**Status:** Complete

---

## Session 12: Phase 1, PR 11: Setup wizard (branch `feat/setup-wizard`)

**Date:** 2026-12-17
**Scope:** Mridu chose "Setup wizard".
**Done:** `site.name` and `setup.completed` in `packages/core`, new `site` and `setup` groups on `GET` and `PATCH /api/v1/settings`, and the five-step wizard at `/admin/setup` (name, domain, Resend key, import, agents) with a first-visit redirect for the owner. No migration, no new package, no changeset. D-029. `docs/API.md` updated.
**Decisions:** D-029 (Proposed).
**Checked:** typecheck 20 of 20, lint clean, `pnpm test` 126 of 126, `test:workers` 114 of 114, `test:access` 16 of 16, `test:approval` 1 of 1, `db:check`, licence check, migrations apply locally, `cf build`. I clicked through the wizard in Chromium with the API faked. I broke the code on purpose 3 ways (allow `completed: false`, skip the name check, remove the owner guard), and a test failed each time.
**Not done:** Domain and import steps (shown disabled). "Add records on Cloudflare". The dark theme of the wizard was not looked at. A Playwright test for the wizard.
**Status:** Complete

---

## Session 11: Phase 1, PR 10: Agent keys (branch `feat/agent-keys`)

**Date:** 2026-12-17
**Scope:** Mridu chose "Team and Agent keys". Only Agent keys were built, because Team has no design and no doc.
**Done:** `agent_keys` table (migration 0005, additive), key functions in `packages/core` (make, list, revoke, authenticate), `GET`, `POST` and `DELETE /api/v1/keys`, a shared `ownerGuard`, the Agent keys and API page (MCP address, key table, new key form with the secret shown once, revoke, scopes box). No new package, no changeset. D-028. `docs/API.md` updated.
**Decisions:** D-028 (Proposed). Open question for Mridu: no `Idempotency-Key` replay on `POST /keys`.
**Checked:** typecheck 20 of 20, lint clean, `pnpm test` 121 of 121, `test:workers` 108 of 108, `test:access` 16 of 16, `test:approval` 1 of 1, `db:check`, licence check, test-integrity check, migration 0005 applies locally, `cf build`. I opened the page in Chromium with the API faked and clicked through make, copy, saved and revoke. I broke the code on purpose 6 ways (revoked key works, secret stored plain, ended key works, secret in the list, editor allowed, scope check removed). The last one passed at first because only the route checked scopes, so I added a test on the service layer and it then failed as it should.
**Not done:** Team section. Rows for the settings and keys routes in `tests/access/matrix.ts` (I tried, and the test-integrity check flagged removed lines in a protected access file, so I put the file back; it needs Mridu to name the change). No route or MCP tool accepts a key yet. The dark theme of the page was not looked at. A Playwright test for the page.
**Status:** Complete

---

## Session 10: Phase 1, PR 9: Site design settings (branch `feat/settings-publication`)

**Date:** 2026-12-17
**Scope:** Mridu chose "Settings: Publication and Site design". The design (`SCREENS.pdf`) has a Site design screen and no Publication screen, so only Site design was built.
**Done:** `site.design` setting with defaults and checks in `packages/core`, a `design` group on `GET` and `PATCH /api/v1/settings`, and the Site design page with a live preview. No migration, no new package, no changeset. D-027. `docs/API.md` updated.
**Decisions:** D-027 (Proposed).
**Checked:** typecheck 20 of 20, lint clean, `pnpm test` 115 of 115, `test:workers` 90 of 90, `test:access` 16 of 16, `test:approval` 1 of 1, `db:check`, licence check, test-integrity check. I opened both settings pages in a real browser (Chromium, API faked) and clicked through theme, accent, headings, phone preview and Save. I broke the code on purpose 3 ways (tagline length unchecked, damaged saved value not cleaned, save sends every field) and each made a test fail. My first backup for the third check overwrote a file, so I rewrote it from my earlier text and re-ran every check.
**Not done:** Publication section (no design). Logo upload. The public site does not read the design yet. Dark theme of the new page was not looked at.
**Status:** Complete

---

## Session 09: Phase 1, PR 8: Settings and the Resend key (branch `feat/settings-resend`)

**Date:** 2026-12-17
**Scope:** The Email sending screen from `SCREENS.pdf`, with the encrypted Resend key, the live domain records, the audience picker and the ResendGate.
**Done:** `secrets` table (migration 0004, additive), core functions for secrets and email settings, a Resend client for domains and segments, the `ResendGate` Durable Object (also in the setup command's config text), the settings routes, `emailFor` using the saved key, and the Settings and Email sending pages. New package `zod` (approved). D-026. API additions in `docs/API.md`. No changeset (nothing is released yet).
**Decisions:** D-026 (Proposed). Mridu chose: everything on the PDF page, and the three rules shown on and locked.
**Checked:** typecheck 20 of 20, lint clean, `pnpm test` 111 of 111, `test:workers` 84 of 84, `test:access` 16 of 16, `test:approval` 1 of 1, `db:check`, licence check, test-integrity check, `pnpm db:migrate:local` applies 0004, and `cf build` declares the Durable Object. I broke the code on purpose 5 ways (owner check off, gate sends to any host, no spacing, fixed row ID in the encryption, key echoed in an answer). Each made a test fail. I added the new table to four test files' table lists and to the exact table list in `db.test.ts`.
**Not done:** The screen was not opened in a browser. No run against a real Resend account. The other Settings sections. The setup wizard Resend step. Approval gate for creating segments. Email send through the gate on a deployed site.
**Status:** Complete

---

## Session 08: Phase 1, PR 7: setup command (branch `feat/setup-command`)

**Date:** 2026-12-17
**Scope:** Build `packages/create-altpress` (the setup command), as in `docs/DEPLOYMENT.md`.
**Done:** The command: questions, `--dry-run`, release download, `cf` steps (sign in, create D1, KV and R2, migrations, deploy), secret making, config writing, first owner and first sign-in link. Local database fix: `cf dev` and the db scripts now share one file. New dev package `@types/node` (approved). D-025. No migration, no API change, no changeset (package is private).
**Decisions:** D-025 (Proposed). Mridu chose: full flow tested with a fake `cf`, and download of the tagged release.
**Checked:** typecheck 20 of 20, `pnpm test` 95 of 95, `test:workers` 62 of 62 (6 new tests prove Better Auth accepts the owner link, uses it once, refuses it after 15 minutes and stores no IP), build with `tsc`, dry run through the built command, and `cf dev` answering with a migrated database. I broke the code on purpose 4 ways (wrong stored link name, a secret on a command line, a dry run that runs commands, an unchecked value in the config). Each made a test fail.
**Not done:** A real run on a Cloudflare account (Mridu, on a test account). Publishing the package. `altpress update`. Queues. Custom domain. The `cf` secret step is the least certain part (see D-025).
**Status:** Complete

---

## Session 07: Phase 1, PR 6: dashboard shell (branch `feat/dashboard-shell`)

**Date:** 2026-12-17
**Scope:** Build the dashboard shell so it matches the screens in `SCREENS.pdf`: sign in, Check your email, the side menu, top bar and the empty Posts page, in light and dark.
**Done:** `packages/dashboard` (router, tokens, sign-in with magic link and passkey, side menu, top bar, user menu with Sign out, theme switch, empty Posts page, "not built yet" pages), the `/admin` Astro page, `siteInfo` (site name and domain), and the OFL-1.1 licence for fonts. 11 new packages, all approved by Mridu. D-024. No migration, no API change, no changeset.
**Decisions:** D-024 (Proposed).
**Checked:** typecheck 20 of 20, lint, `pnpm test` 67 of 67, `test:workers` 56 of 56, `cf build`. I ran the app with `cf dev` and compared screenshots with the PDF in a headless browser. I fixed two differences: a monospace font on the Ctrl K hint and the clipped active-item bar. I broke the code on purpose 3 ways. Two made a test fail. The third (a non-text site name) gave the same result, because a `try/catch` already hides it, so it is not a gap.
**Not done:** Search, the bell, New post, the Approvals count, the Setup wizard, Home and the Posts table (later PRs). Theme saved per account. Other Indian scripts for fonts. A browser test in CI. A full passkey round trip in a browser. The PDF is not in the repo.
**Status:** Complete

---

## Session 06: Phase 1, PR 5: Worker shell (branch `feat/worker-shell`)

**Date:** 2026-12-17
**Scope:** Build the one Worker: Hono for `/api` and `/auth`, Astro 7 for the rest.
**Done:** `apps/worker` now has `cloudflare.config.ts`, `astro.config.mjs`, `src/worker.ts`, `src/app.ts` (health route, API 404 shape, `/auth` through Better Auth), `src/email.ts` and a placeholder home page. `pnpm dev` runs `cf dev`. 6 new tests and a test helper that resets the database. New packages `astro`, `@astrojs/cloudflare`, `hono` and `cf`, approved by Mridu. D-023. No migration, no change to the API contract (one new route, `GET /api/v1/health`), no changeset.
**Decisions:** D-023 (Proposed). Astro 7 replaces Astro 6 in the docs.
**Checked:** typecheck, `test:workers` 51 of 51, `cf build`, `cf deploy --dry-run` (lists all bindings), and `cf dev` answered health, the API 404, the home page and `/auth/get-session`. I broke the code on purpose 4 ways (link from request address, outbox guard removed, outbox in production, API fallback removed). Each made a test fail. The guard hook blocks a command with destructive SQL text, so I wrote the test helper with the file tool.
**Not done:** `cf dev` and `db:migrate:local` use different database files (see D-023). Sign-in mail in local dev. `ResendGate` and the encrypted Resend key. CI does not build the Worker yet.
**Status:** Complete

---

## Session 05: Phase 1, PR 4: email and sign-in (branch `feat/auth-email`)

**Date:** 2026-12-17
**Scope:** Build `packages/email` and `packages/auth`, and add the passkey table.
**Done:** `packages/email`: `EmailProvider`, a test outbox that throws unless `ENV=test`, a Resend adapter on `fetch` (11 tests). `packages/auth`: `createAuth` (Better Auth, Drizzle adapter, magic link, passkey, no password, no sign-up, no IP tracking, our ID generator) and `actorFromSession`. `packages/db`: `passkey` table (migration 0001), `session.ip_address` and `session.user_agent` (0002), and triggers that keep both empty (0003). All three migrations are additive. 13 new tests in `apps/worker/test/auth.test.ts`. `pnpm test:coverage`. New packages `better-auth`, `@better-auth/passkey` and `@vitest/coverage-v8`, all MIT and approved by Mridu. D-022. No API or MCP change, no changeset.
**Decisions:** D-022 (Proposed). Better Auth would not start without the two session columns. I asked Mridu, who chose locked columns and approved changing the old db test. That test is now: only `session` has such columns, only these two, and they refuse any value.
**Checked:** typecheck 20 of 20, `test:workers` 45 of 45, `pnpm test` and `test:coverage` pass (crypto and email 100% lines), `db:check` passes. I broke the code on purpose 10 ways. Each made a test fail, except one: with passwords turned on, the old test still passed, so I made the test try a password sign-up. The same break now fails it. The break test also showed that Better Auth does try to save the IP and user agent, so the blanking hook is needed. Mistake: while cleaning up I ran a restore on the wrong file and put the email placeholder back. I noticed in the status output and restored it from my saved copy, then re-ran its tests.
**Not done:** The `ResendGate` Durable Object and the encrypted Resend key (Worker PR). Passkey sign-in end to end in a browser. Google and GitHub sign-in. Coverage for core and auth. Invites for editors and authors. The first owner is made by the setup command (PR 6).
**Status:** Complete

---

## Session 04: Phase 1, PR 3: core package (branch `feat/core-package`)

**Date:** 2026-12-17
**Scope:** Build the first part of `packages/core`: roles and key scopes, permission checks, the activity log and settings.
**Done:** `decide` and `assertAllowed` (owner, editor, author, reader, agent key scopes, system), `CoreError`, `recordActivity`, `activityInsert`, `listActivity` (newest first, cursor paging, page size 50, at most 100), `getSetting` and `setSetting` (owner only, setting and log entry saved in one batch). `@altpress/db` is a dependency of core, and core of the worker (workspace links only, no new outside package). D-021. No migration, no API or MCP change, no changeset.
**Decisions:** D-021 (Proposed).
**Checked:** typecheck 20 of 20, `test:access` 16 of 16 (the new `tests/access/permissions.test.ts` adds a new file, it changes no existing test), `test:workers` 30 of 30 (14 new in `apps/worker/test/core.test.ts`, run in workerd with the real migration). I broke the code five ways on purpose: editor may manage settings, author publish ignoring the owner setting, key publish without approval, setting saved apart from its log entry, cursor without the ID tie-break. Each one made a test fail.
**Not done:** The approval gate, posts and the other service functions. Better Auth is not wired to `Actor` yet (PR 4). Settings are owner only for reading too, so the reader site needs its own copy later (the KV snapshot). Open questions: `@vitest/coverage-v8` for the crypto 90% rule, and the Resend adapter in PR 4.
**Status:** Complete

---

## Session 03: Phase 1, PR 2: db package (branch `feat/db-package`)

**Date:** 2026-12-17
**Scope:** Build `packages/db`: the first tables, migrations, seed data and the db scripts.
**Done:** Drizzle schema for `user`, `session`, `account`, `verification`, `settings` and `activity_entries`. First migration `0000_melted_violations.sql` (only CREATE statements, so it is additive). `createDb`, `seed/seed.sql` (made-up people only), `wrangler.jsonc` for local use only. Scripts `db:generate`, `db:check`, `db:migrate:local` and `db:seed`, also at the root. 12 tests in `apps/worker/test/db.test.ts` that run the real migration in workerd. New dependency `drizzle-orm` (Apache-2.0), approved by Mridu. D-020.
**Decisions:** D-020 (Proposed). No IP or user agent columns. Passkey table waits for the auth PR.
**Checked:** typecheck 20 of 20, lint clean, `pnpm test` 48 of 48, `test:workers` 16 of 16, licence check passes, `db:check` passes. `db:migrate:local` and `db:seed` ran on a fresh local database. I broke things on purpose: a bad migration with an `ip_address` column fails the no-IP test, and a new column in the schema makes `db:check` fail. Found that drizzle-kit exits with 0 even when it crashes, so `db:check` passes only when drizzle-kit says "No schema changes". Not run: CI on GitHub.
**Not done:** PRs 3 to 6. The OAuth token columns in `account` are plain text and need review in the auth PR. Still open: approve `@vitest/coverage-v8` for the crypto 90% rule, and the additive-migration CI check (needs a workflow change).
**Status:** Complete

---

## Session 02: Phase 1, PR 1: crypto package (branch `feat/crypto-package`)

**Date:** 2026-12-17
**Scope:** Start Phase 1. Plan it as six PRs, and build the first: `packages/crypto`.
**Done:** `packages/crypto` with `createKeyRing`, `encryptSecret`, `decryptSecret`, `reencryptSecret`, `fingerprint` and `lastFour`, written test first (26 tests). Valid made-up keys in `apps/worker/.dev.vars.example`. D-019. A note on key format in `docs/SECURITY.md`. No new dependencies, no migrations, no API or MCP changes.
**Decisions:** D-019 (Proposed). Phase 1 plan: PR 1 crypto, PR 2 db, PR 3 core, PR 4 email and auth, PR 5 worker and dashboard shell, PR 6 setup command.
**Checked:** typecheck passes in all packages, lint clean, `pnpm test` all pass (26 new). I broke the code on purpose in two copies (no row binding in the encryption, and the same IV every time). Each copy failed 2 tests, so the tests do catch those mistakes. Not done: a coverage report. The 90% limit for `packages/crypto` is in `docs/TESTING.md`, but no coverage tool is installed. It needs a new package (`@vitest/coverage-v8`), so I am asking first.
**Not done:** PRs 2 to 6. Open questions for Mridu: whether Phase 1 includes the Resend adapter (PR 4), and `cloudflare.config.ts` or a Wrangler file (PR 5).
**Status:** Complete

---

## Session 01: Phase 0 repo setup (branches `claude/focused-cannon-uidivt`, `chore/phase-0-setup`, `ci/phase-0-workflows`)

**Date:** 2026-12-17
**Scope:** Put the docs from the zip into the repo and commit them. Then plan and build Phase 0 in two PRs: workspace and tooling, then CI.
**Done:**
- PR #1 (merged): all docs, `.claude/` settings, guard hook and skills, licence files. `WHERE-FILES-GO.md` was left out on purpose.
- PR #2 (merged): pnpm workspace with Turborepo, strict TypeScript, Biome, Changesets. `apps/worker` and 19 package placeholders. `packages/ids` with `generateId` (test first). Vitest, the Workers test pool, Playwright. `tests/` folders, empty access matrix, approval action list. Every script in `CLAUDE.md` > Commands. `.dev.vars.example`. No migrations, no API or MCP changes, no changeset.
- This PR: `ci.yml`, `release.yml`, `deploy-staging.yml` (switched off), `renovate.json`, `scripts/licences.mjs` and `scripts/test-integrity.mjs` with tests, and a note in `docs/DEPLOYMENT.md`. Added `scripts/**/*.test.mjs` to the unit test include in `vitest.config.ts`.
**Decisions:** D-017 (use `@cloudflare/vitest-plugin`, the renamed Workers pool). D-018 (agents never add `destructive-migration`; an agent adds `approved-test-change` only for a change Mridu named). PR #3 got the label for its workflow and `vitest.config.ts` changes, and CI then ran green (all 4 jobs). Fixed a flaw: CI now also runs when a label is added or removed. Plan agreed with Mridu: docs PR first, then two Phase 0 PRs. `pnpm size` stays a notice until Phase 2. `deploy-staging.yml` stays off. The changeset check is not built (all packages are private).
**Checked:** Local, from `pnpm install --frozen-lockfile`, in CI order: typecheck 20 of 20 packages pass, lint 80 files clean, `pnpm test` 21 of 21, `test:workers` 3 of 3 (D1, KV, R2 in workerd), `test:access` 2 of 2, `test:approval` 1 of 1, `test:privacy`, `test:import` and `test:e2e` exit 0 with no tests, `scripts/licences.mjs` passes. Found and fixed one bug in my own test-integrity check (it counted skip text inside a string), with a test first. Run against `main`, the check lists the three workflow files and the `vitest.config.ts` change, so this PR needs the `approved-test-change` label. Not run: the workflows on GitHub (they run for the first time on this PR). The guard hook blocked two shell commands because their text contained the release publish command. I wrote the workflow files with the file editor instead.
**Not done:** Mridu must: add the `approved-test-change` label to this PR, turn on branch protection on `main`, install the CLA bot and Renovate, add the GitHub secrets (`CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `NPM_TOKEN`), create the staging site, delete the remote branches `claude/focused-cannon-uidivt` and `chore/phase-0-setup` (this environment cannot), paste the AGPL-3.0 text into `LICENSE`, and confirm the MPL-2.0 and LGPL dev-tool licences. Phase 0 is not done until a merge deploys staging and `release.yml` runs green. Still open: additive-migration check, upgrade test, `cf build` and dry-run (Phase 1), `.size-limit.json` (Phase 2), changeset check.
**Status:** Complete

---

## Session 00: Repo docs written before any code (no branch)

**Date:** 2026-12-15
**Scope:** Write the docs that future people and agents need to work in this repo, in the style of Mridu's Passby repo.
**Done:** `CLAUDE.md`, `AGENTS.md`, `DESIGN.md`, `README.md`, `LICENSE`, `CONTRIBUTING.md`, `CLA.md`, `SECURITY.md`, `.gitignore`, `.claude/` (settings, guard hook, `ship` and `log-session` skills) and `docs/` (PRD, ARCHITECTURE, API, AI_AGENTS, ANALYTICS, SECURITY, SCREENS, DEPLOYMENT, TESTING, DECISIONS, ROADMAP, this log). PRD, ARCHITECTURE, AI_AGENTS, ANALYTICS, SCREENS and `DESIGN.md` are copied from the Claude Docs of 13 to 15 Dec 2026.
**Decisions:** D-001 to D-015 in `docs/DECISIONS.md`. Only D-001, D-002 and D-003 are confirmed by Mridu.
**Checked:** guard hook tested by hand on 12 sample commands and edits: all gave the expected block, ask or pass. No em dashes in any written file. No app code exists, so no other checks ran.
**Not done:** All of Phase 0. Open decisions in `CLAUDE.md`. The CLA needs a lawyer's check.
**Status:** Complete

---
