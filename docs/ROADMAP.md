# Roadmap

What to build next, in order. Each phase ends with something an owner can use. Update a row when its state changes (the `log-session` skill does this). The phases follow the build order in `docs/PRD.md` and are **(proposed)**.

States: Not started · In progress · Done · Blocked

| Phase | What | State |
|---|---|---|
| 0 | Repo setup | In progress (branch protection, the CLA bot and Renovate are Mridu's) |
| 1 | Base: setup command, tables, owner sign-in, roles, settings | Done |
| 2 | Write and publish | Done |
| 3 | Newsletter | Done |
| 4 | Move in and move out | Done |
| 5 | Agent door | Done |
| 6 | First two agents | In progress (a real run with Exa and Workers AI is left) |
| 7 | Polish and open beta | In progress (own analytics moved after the MVP, owner docs and the beta are left) |

"Done" means built and tested here. It does not mean tried on a real site. Phase 0 is not "Done" because Mridu's own tasks are still open.

## Where we are (31 Dec 2026)

**Not in place yet:**
- Own analytics (site script, page views, reader timeline, Attention Score). Mridu moved them after the MVP (D-141). Only delivery numbers (D-086) and link clicks (D-091) exist.
- Browser tests are built in part (D-144). Not written: a post with a picture, sending, import and export, keyboard only. The dashboard does not shrink to a phone (needs a decision and work). The browser tests have run only on a developer computer, not yet in CI.
- The privacy test suite is built (`tests/privacy/`, D-143). What is left: session storage after a consented link, withdrawing consent, and the site script, which wait for own analytics (D-141).
- Size budgets. `pnpm size` only prints a notice.
- In CI: the additive-migration check, the upgrade test, and the dry-run build. The dry-run build is run by hand before each PR.
- Owner docs (a getting-started guide).

**Never run for real:** Exa and Workers AI, a real Resend send of the test email, the first copy made by the real Images binding for email, real MCP clients (Claude, ChatGPT), and most new screens in a real browser (the trash lists, the publish warning, "Send a test to me", "Check the links", "Check the pictures").

**Only Mridu can do:** branch protection, the CLA bot and its legal text, Renovate, GitHub secrets, a staging site, the AGPL text in `LICENSE`, the consent decision, Turnstile keys.

**Next, in the order I would take it:** try the built parts on a real site and fix what breaks, then the rest of the browser tests, then owner docs, then the beta with a few writers. Own analytics come after that.

---|---|---|
| 0 | Repo setup | In progress |
| 1 | Base: setup command, tables, owner sign-in, roles, settings | In progress |
| 2 | Write and publish | Not started |
| 3 | Newsletter | Not started |
| 4 | Move in and move out | Not started |
| 5 | Agent door | Not started |
| 6 | First two agents | Not started |
| 7 | Polish and open beta | Not started |

---

## Phase 0: Repo setup

- pnpm workspaces + Turborepo, TypeScript strict, Biome.
- Every package folder in the repo map in `CLAUDE.md`, each with a placeholder that builds.
- `packages/ids` with `generateId(prefix)` and its tests.
- Vitest with the Workers pool, Playwright, axe-core, size-limit.
- Every script in `CLAUDE.md` > Commands, even if a test folder is still small.
- `tests/access/matrix.ts` (empty to start) and the approval test harness.
- `ci.yml` and `release.yml` as in `docs/DEPLOYMENT.md`. Branch protection on `main`. CLA bot. Renovate.
- `apps/worker/.dev.vars.example`.

Done when: a PR runs every check, Mridu can merge it only when green, the merge deploys staging from `main`, and the release workflow runs green.

## Phase 1: Base

- `packages/db`: first tables (settings, Better Auth tables, activity log) and migrations.
- `packages/crypto`: AES-256-GCM storage, HMAC fingerprints, key versions. Full tests.
- `packages/auth`: magic link sign-in for the owner, passkeys, roles (Owner, Editor, Author).
- `packages/core`: the service layer skeleton, permission checks, the activity log.
- `packages/create-altpress`: setup command on a fresh Cloudflare account. (Built and tested with a fake `cf`. Not yet run on a real account.)
- Dashboard shell: sign in, side menu, settings screen. (Sign in, side menu, empty Posts page and the Email sending, Site design and Agent keys settings screens the first-run setup wizard, the Posts list (read-only, with a draft API) the Activity log and the approval gate with the Approvals screen, publishing a post (publish and take down from the Posts list), the agent key door on the posts routes, and edit and delete of posts are done. The editor screen (write, autosave, publish) is built; pictures (upload, drag and drop, paste, alt text) are built; its side panel and slash menu are not. The other settings sections are not.)

Done when: `npx @altpress/altpress@latest` makes a working site on a fresh account and the owner can sign in.

## Phase 2: Write and publish

Editor (Tiptap, built), tags (built: up to 5 a post, tag pages, filter), categories (built: one for each post, `/category/{slug}`, picked in the Settings drawer; rename and delete for tags and categories, with redirects, built through the API and a Settings screen), tag and category pages in the sitemap and `llms.txt`, team settings (built: the Owner adds, changes and removes Editors and Authors), dashboard Home (built, posts and approvals data only), images (built: R2 upload, media library screen and a picker for the cover; smaller copies on request with the Images binding, `srcset` on post pages), scheduling (built: Workflow plus cron), reader site with the default theme (home, post page, `/{slug}.md` and `llms.txt` are built, edge cache built, pictures show), SEO basics (sitemap, RSS, robots and meta tags built; per-post search title, description, address and share image built), trash (built: 30 days, restore as a draft, purge by the cron), site search (built: SQLite full-text search, `/search`, a box on every reader page, a limit of 20 searches a minute for each reader), custom domain.

Done when: the owner writes a post with images, schedules it, and it appears on their domain.

## Phase 3: Newsletter

Built so far: the `subscribers` table, the sign-up form, the confirm email and the confirm page (double opt-in, D-071). Turnstile bot check on the form (keys entered on Settings > Email sending, D-073) and a limit for each reader (D-072). A confirmed reader becomes a Resend contact in the chosen segment (D-074). Resend webhook marks hard bounces, complaints and unsubscribes (D-075). The webhook secret is entered on Settings > Email sending (D-076). The subscriber list with a tab for each status (D-077). The email version of a post (D-078). The `issues` table and the rules to queue a send, with approval (D-079). The send itself: `SendIssue` and `SendLock` (D-080). The Newsletter page and the "Email to readers" panel (D-081). The `request_send` tool for agent keys (D-082). The test email (D-083). Cancel a scheduled send and try a failed one again (D-084). A sender domain check (D-085). Delivery numbers per issue (D-086). A limit on test emails (D-087). A postal address in the email footer (D-088). Topics: the owner makes them, every email goes to one (D-090). Link clicks counted for each issue, with scanner clicks kept apart (D-091). The reading-insights box on the confirm page (D-092), and the reader's own preferences page to change it (D-093). Not built: reader choice on the sign-up form, copying a reader's topic choices back, search, export and remove, the screens to send and watch an issue, cancel a scheduled send, the agent tool. The owner can download the list as a CSV file and erase a reader: Resend first, then the reader and their consent answers, keeping only a one-way stamp of the address (D-094).

Subscribe form with Turnstile and double opt-in, subscriber list, topics, connect Resend (domain, topics, webhook), encrypted Resend keys and IDs, send a post as a broadcast through the `SendIssue` Workflow, unsubscribe and bounce sync.

Done when: a reader subscribes, confirms, and gets an issue, and an unsubscribe in Resend shows in AltPress at once.

## Phase 4: Move in and move out

Substack and WordPress importers, old-link redirects, subscriber import with approval, export zip, nightly backup to R2. Built so far: the export zip, built while it downloads, with posts, pages, pictures, subscribers and topics (D-095). The nightly backup of the database to R2, started by the 5-minute clock, with the last 14 kept and a card to download them (D-096). The Substack importer for posts: the zip is read in the browser, and each post comes in as a draft with its pictures copied into AltPress (D-097). Old Substack addresses (`/p/my-post`) go to the imported post once it is published (D-098). The WordPress importer for posts, with tags, category and old addresses (D-099). Imported posts keep their original publish date (D-100). People from a Substack list or a CSV file come in as "waiting to confirm", with no email sent (D-101, D-102). A button sends them the confirm email, with the postal address and a stop link (D-103, D-104). It sends in the background (D-105), with one reminder for people who did not click (D-107). Not built: WordPress pages, a screen for redirects, a restore command.

Done when: the import tests pass on the real fixtures and an export has every post and subscriber.

## Phase 5: Agent door

Public API at `/api/v1` as in `docs/API.md`, MCP server, agent keys with scopes, the approval gate and approval cards, the activity log screen.

Built so far: the MCP server at `/mcp` with eleven tools (drafts, tags, categories, cover pictures, approvals, send requests, a subscriber count), agent key sign-in and OAuth sign-in for connected apps (Claude, ChatGPT). Not yet run against a real client.

Done when: Claude, connected by MCP, makes a draft and asks to publish, and the owner approves it in the dashboard. The access and approval tests cover every route and tool.

## Phase 6: First two agents

Newsletter writing agent, then Research agent, as in `docs/AI_AGENTS.md`. AI Gateway, budgets and the kill switch.

Built so far (D-111): the shared base. A run log (`agent_runs`), a monthly cap and a pause switch for each agent, the kill switch, and one safe door to a Workers AI model (`runModel`). No agent exists yet. The dashboard screen for the caps is built (D-112). The Research agent works through the API with Exa (D-113). The screen for the key, questions and packs is built (D-114). A research pack can be added to a post from the editor, at the cursor (D-115, D-124) and deleted (D-116). A deleted pack stays in a trash for 30 days and can be restored (D-122). The Newsletter writing agent works through the API (D-117); its screen is built (D-118). A post has a subject line and a preview text for its email (D-119). The letter can use a research pack (D-120) and can be deleted (D-121). Agent text has a teal bar in the editor (D-126), and an "Accept agent text" button takes it off (D-127). A warning shows before publishing agent text, with the number of parts and a button that shows the first one, Previous and Next buttons, and a "Part 2 of 3" line (D-128, D-131, D-133, D-134, D-135). The trash for packs, letters and posts can be emptied early, or one item at a time (D-129, D-130, D-132). A letter has a "Send a test to me" button (D-136), a "Check the links" button (D-137) and a "Check the pictures" button (D-138). The email sends a smaller copy of very wide pictures (D-139). A deleted letter comes back when its post is restored (D-123), or from a "Recently deleted letters" list (D-125). Next: a real run to check Exa and Workers AI.

Done when: each agent makes a useful draft, stays inside its budget, and can't publish or send.

## Phase 7: Polish and open beta

Email stats (built: delivery numbers D-086 and link clicks D-091), the update command (built, D-061), owner docs, invite a few writers. Own analytics from `docs/ANALYTICS.md` (site script, page views, timeline, Attention Score) moved to after the MVP (D-141).

Done when: a few writers run their own AltPress and have updated it at least once.

---

## Right after the MVP

Own analytics (D-141), a reader consent banner, paid subscriptions (Razorpay, then Stripe), welcome emails, site search, the CRM agent, outgoing webhooks, a "Deploy to Cloudflare" button.
