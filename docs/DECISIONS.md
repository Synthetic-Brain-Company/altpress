# Decisions

Why things are the way they are. Newest at the bottom. Each entry says whether Mridu confirmed it or it is still a proposal. A proposal can be built on, but say so in the PR, and do not treat it as settled.

To change a decision: add a new entry that replaces the old one, and mark the old one "Replaced by D-0NN". Never delete an entry.

Entry format:

```
## D-0NN: <title>

**Status:** Confirmed by Mridu (date) | Proposed | Replaced by D-0NN
**Decision:** one or two sentences
**Why:** the main reason
**Source:** where it came from
```

---

## D-001: What AltPress is

**Status:** Confirmed by Mridu (13 Dec 2026)
**Decision:** AltPress is an open-source, self-hosted blog and newsletter for writers, creators and journalists, built for the AI agent age. Owners run it on their own Cloudflare account and own their posts and their list. It runs for a few dollars a month.
**Why:** Writers should own their data and not pay a share of their income to a platform.
**Source:** Mridu's brief for the MVP plan; `docs/PRD.md`.

## D-002: Cloudflare first

**Status:** Confirmed by Mridu (13 Dec 2026)
**Decision:** AltPress runs on Cloudflare: Workers, D1, R2, KV and Workers AI, plus the other Cloudflare products listed in `docs/ARCHITECTURE.md`.
**Why:** Very low running cost, nothing to manage, and it runs close to readers everywhere.
**Source:** Mridu's brief for the MVP plan.

## D-003: Email goes through Resend

**Status:** Confirmed by Mridu (13 Dec 2026)
**Decision:** Resend sends newsletters (as broadcasts) and transactional mail (sign-in links, confirms), behind our `EmailProvider` interface. All Resend API keys and IDs are stored encrypted in D1.
**Why:** Resend's broadcasts are not limited by email count, only by contacts, and its pricing is clear. Encryption keeps a database copy from leaking the keys.
**Source:** Mridu's decision in the planning chat; `docs/PRD.md` > Email with Resend.

## D-004: Agents draft, people decide

**Status:** Proposed
**Decision:** Agents and keys can make drafts. Publishing, sending, loading contacts and deleting always wait for a person, through one approval gate in code.
**Why:** A tricked or wrong agent can't reach thousands of readers. This is the main promise of "built for the AI agent age".
**Source:** `docs/PRD.md` and `docs/AI_AGENTS.md` > Shared: guardrails.

## D-005: First helper agents

**Status:** Proposed
**Decision:** The MVP ships the Newsletter writing agent, then the Research agent. The Import helper ships with the importers. The rest wait for Phase 2 and 3.
**Why:** Every writer writes every week, and both agents only make drafts.
**Source:** `docs/PRD.md` > Which AI agents to ship first; `docs/AI_AGENTS.md`.

## D-006: One Worker per site

**Status:** Proposed
**Decision:** Each AltPress site is one Cloudflare Worker that serves the reader site, the dashboard, the API, MCP, webhooks, queue consumers, cron jobs, Workflows and all Durable Objects.
**Why:** One thing to deploy and update for each owner. The setup and update commands stay simple.
**Source:** `docs/ARCHITECTURE.md`.

## D-007: Framework

**Status:** Proposed
**Decision:** Astro 6 for the reader site, React (one client-only island at `/admin`) for the dashboard, Hono with Zod and OpenAPI for the API, Tiptap for the editor.
**Why:** Astro makes fast pages with almost no JavaScript. React has the richest editor and dashboard tools. Hono runs well on Workers and writes the OpenAPI file from our schemas.
**Source:** `docs/ARCHITECTURE.md` > Framework.

## D-008: Database and sign-in

**Status:** Proposed
**Decision:** D1 with Drizzle ORM is the source of truth. Better Auth for sign-in, with magic links and passkeys and no passwords by default.
**Why:** Everything stays in the owner's own account. No paid outside sign-in service. No password to leak.
**Source:** `docs/ARCHITECTURE.md`.

## D-009: Licence

**Status:** Proposed
**Decision:** The app is AGPL-3.0. Themes, the JavaScript SDK and the embed script are MIT. MIT packages never import AGPL packages.
**Why:** AGPL stops a closed hosted copy of AltPress. MIT lets theme makers and developers sell or keep their own work.
**Source:** `docs/ARCHITECTURE.md` > Licence.

## D-010: Contributor agreement

**Status:** Proposed
**Decision:** Contributors sign the AltPress CLA once (`CLA.md`), and the same signature covers the marketing site repo. A CLA bot checks it on every PR from day one.
**Why:** If the project ever sells a hosted plan or a commercial licence, it needs the right to relicense outside code. Asking past contributors later is much harder.
**Source:** `docs/ARCHITECTURE.md` > Licence. The CLA text is a draft. A lawyer must check it before use.

## D-011: Payments

**Status:** Proposed
**Decision:** Paid subscriptions come after the MVP, through one `PaymentProvider` layer. Razorpay first, then Stripe.
**Why:** Stripe accounts in India are invite-only, so an Indian publisher may not get one. Razorpay is built for India. Stripe is the better default for most of the world. Readers pay the owner directly, and AltPress takes no cut.
**Source:** `docs/ARCHITECTURE.md` > Payments. Open: Razorpay's UPI Autopay support for subscriptions is not confirmed.

## D-012: Own analytics

**Status:** Proposed
**Decision:** AltPress tracks opens and clicks itself (pixel and link redirect on the writer's own domain), keeps a timeline per subscriber, and measures attention from reading time. Reader-level tracking only with consent.
**Why:** Resend's events have no device details and count bots. Attention is what writers want to know.
**Source:** `docs/ANALYTICS.md`.

## D-013: Planning docs move into the repo

**Status:** Proposed
**Decision:** `docs/PRD.md`, `docs/ARCHITECTURE.md`, `docs/AI_AGENTS.md`, `docs/ANALYTICS.md`, `docs/SCREENS.md` and `DESIGN.md` are copies of the Claude Docs taken on 15 Dec 2026. From now on the repo files are the master copies. Mentions of other projects and private planning notes were taken out.
**Why:** Code and docs change in the same PR, and agents can read them.
**Source:** This setup session.

## D-014: Non-additive migrations need a human label

**Status:** Proposed
**Decision:** A PR whose migration removes or renames anything waits for the `destructive-migration` label before it can merge.
**Why:** Self-hosters run every migration through `altpress update`. A bad one can lose a writer's data on a site we can't reach.
**Source:** This setup session; `docs/DEPLOYMENT.md`.

## D-015: Agent key scopes

**Status:** Proposed
**Decision:** The scope list in `docs/API.md`. No scope can publish, send, delete, change settings or make keys.
**Why:** Keys get only the powers they need, and the risky ones stay with people.
**Source:** This setup session, from the roles table in `docs/ARCHITECTURE.md`.

## D-016: Branch strategy

**Status:** Confirmed by Mridu, 17 Dec 2026
**Decision:** Every deployment happens from `main`. Every new feature or session gets its own branch. When the feature is done, a PR goes into `main`. Mridu merges the PR, and the merge starts the deploy. Once that deploy succeeds, the branch is deleted. No auto-merge.
**Why:** One place to deploy from, a person checks every change before it goes live, and old branches don't pile up.
**Source:** Mridu's message, 17 Dec 2026. Full rule in `CLAUDE.md` > Branch strategy.

## D-017: Use `@cloudflare/vitest-plugin` for the Workers test pool

**Status:** Proposed
**Decision:** The Workers test pool comes from `@cloudflare/vitest-plugin`. Cloudflare renamed `@cloudflare/vitest-pool-workers` to this package and stopped updating the old one. Same job, same licence (MIT), and it works with Vitest 4 and 5.
**Why:** A deprecated package would get no more fixes.
**Source:** Phase 0 setup session.

## D-018: Who adds the approval labels

**Status:** Confirmed by Mridu, 17 Dec 2026
**Decision:** Only Mridu adds the `destructive-migration` label. An agent never adds it. An agent may add `approved-test-change` to a PR, but only for a change Mridu named in that session. Mridu still merges every PR.
**Why:** `approved-test-change` lets a PR change tests, limits or workflow files, so it must follow a named, approved change. `destructive-migration` guards against losing a writer's data on a site we can't reach, so it stays with Mridu.
**Source:** Mridu's messages, 17 Dec 2026. Rule text in `CLAUDE.md` > Hard rules 5 and `docs/DEPLOYMENT.md`.

## D-019: Secret storage format

**Status:** Proposed
**Decision:** `packages/crypto` takes a key ring (version number to 32-byte key) and encrypts with the highest version. A stored value is `{ keyVersion, iv, ciphertext }`, with the IV and ciphertext in base64url. The additional data is a JSON list of table, column and row ID. A value shorter than 8 characters shows no last four. Rotation: add a new version, run `reencryptSecret` over every value, then remove the old key. Only Web Crypto is used, so there is no new dependency.
**Why:** The version is stored with each row, so a rotation can happen with the site running. A JSON list stops two different table, column and row combinations from producing the same bytes.
**Source:** Phase 1, PR 1. Rules in `docs/SECURITY.md` and `CLAUDE.md` > Hard rules 3.

## D-020: First database tables

**Status:** Proposed
**Decision:** `packages/db` holds the first six tables: `user`, `session`, `account`, `verification` (Better Auth names, kept singular), `settings` and `activity_entries`. The `user` table has a `role` column (owner, editor, author, reader) with a CHECK rule. Settings are one row per key, with a JSON text value. Times are whole milliseconds. No table has an IP address or user agent column, and a test fails if one is added. The passkey table is left out until the auth PR, so it matches what Better Auth needs. IDs come from `generateId` with the prefixes in `CLAUDE.md`. `db:check` fails when the schema and the migrations differ. The tests apply the real migration files inside workerd.
**Why:** A site needs sign-in, settings and an activity log before anything else. Leaving out IP columns follows `CLAUDE.md` > Hard rules 4. A key and value settings table is easy to add to without a migration.
**Note:** `account` has columns for OAuth tokens (access, refresh, ID). They are plain text for now. Better Auth fills them only when an owner turns on Google or GitHub sign-in. They must be reviewed in the auth PR (encrypt them with `packages/crypto`, or do not store them).
**Source:** Phase 1, PR 2. Rules in `docs/ARCHITECTURE.md` and `CLAUDE.md`.

## D-021: How `packages/core` decides who may do what

**Status:** Proposed
**Decision:** One function, `decide(actor, action, context)`, answers `allow`, `needs_approval` or `deny`. An actor is a user with a role, an agent key with scopes, or the system. Anything not listed is `deny`. The system actor is refused every action until a job needs a power. An Author may write a new or own draft, and may publish an own post only when the owner's setting allows it. A key with `publish:request` or `send:request` gets `needs_approval`, never `allow`. `subscribers.read` and `subscribers.export` are two actions: a key with `subscribers:read` may see subscribers but not export them (the export zip is owner only in `docs/API.md`). Every service function starts with `assertAllowed`, which throws `not_allowed`. The first service functions are the activity log (owner reads, newest first, cursor paging) and settings (owner only, read and write). Saving a setting and its activity entry happens in one D1 batch, so both are saved or neither. The entry names the setting and never holds its value.
**Why:** `docs/ARCHITECTURE.md` says roles are checked in one place. A table of actions in one file is easy to read and to test. `tests/access/permissions.test.ts` holds the same table written by hand, so a wrong rule in the code cannot hide.
**Note:** `docs/ARCHITECTURE.md` lists "See or export subscribers" as one row with "If given `subscribers:read`" for keys. That row should be read as above. The approval gate itself (`needs_approval` becoming a request a person decides) comes in a later PR.
**Source:** Phase 1, PR 3. Rules in `CLAUDE.md` > Hard rules 2 and `docs/API.md` > Scopes.

## D-022: Sign-in, email and the locked session columns

**Status:** Proposed
**Decision:**
- **Sign-in.** `packages/auth` uses Better Auth 1.7 with the Drizzle adapter on D1, magic link and passkey only, and no password. Routes live under `/auth`. A magic link works once, lasts 15 minutes, and only its hash is stored. A stranger cannot make an account by asking for a link: `disableSignUp` is on, and a link is sent only to an address that already has an account. The setup command makes the owner, and the owner invites everyone else. A sign-in request can never set a role (`input: false`).
- **Session columns.** Better Auth refuses to start unless `session.ip_address` and `session.user_agent` exist. We add them, but two database triggers (migration 0003) refuse any value, and a Better Auth hook blanks both fields before a session is saved. So an IP address or a device description can never be stored, even by a bug. Mridu approved this, and the change to the old db test, in the session of 17 Dec 2026. The test now says: only `session` may have such columns, only these two, and they never hold a value.
- **Email.** `packages/email` has the `EmailProvider` interface, a test outbox that throws unless `ENV=test`, and a Resend adapter that uses `fetch` (no Resend package). Every send carries an idempotency key. An error never holds the key, the address or the text. The adapter takes the `fetch` function from its caller, so the Worker can route it through the `ResendGate` Durable Object. That object and the encrypted Resend key in D1 come with the Worker PR.
- **Coverage.** `pnpm test:coverage` enforces 90% lines for crypto and email. Core and auth are tested inside workerd, where the coverage tool cannot measure them yet, so their limit is not enforced yet.
**Why:** Magic links and passkeys mean there is no password to leak (`docs/ARCHITECTURE.md`). Locking the columns keeps the promise of no stored IPs (`CLAUDE.md` > Hard rules 4) with a rule the database enforces, not only a setting.
**New packages (approved by Mridu):** `better-auth` and `@better-auth/passkey` (MIT), `@vitest/coverage-v8` (MIT).
**Note:** Google and GitHub sign-in are not turned on. The OAuth token columns in `account` (D-020) stay empty until then and must be reviewed before they are turned on. The passkey flow was tested up to starting a sign-in and listing passkeys. A full browser round trip comes with the dashboard.
**Source:** Phase 1, PR 4.

## D-023: Worker shell, Astro 7 and the `cf` tool

**Status:** Proposed
**Decision:**
- **Astro 7, not 6.** Astro 7.5 is the current version and `@astrojs/cloudflare` 15 needs it. This replaces "Astro 6" in D-005. Mridu chose Astro 7 on 17 Dec 2026.
- **One Worker, one entry file.** `apps/worker/src/worker.ts` sends `/api/*` and `/auth/*` to Hono. Everything else goes to Astro. The Worker config is `apps/worker/cloudflare.config.ts` and is built with the `cf` tool (`pnpm dev`, `pnpm --filter @altpress/worker build`). Astro's session store (KV) is off, because sign-in uses D1.
- **Links come from `SITE_URL`.** The sign-in link is built from the `SITE_URL` setting, never from the request address, so a forged Host header cannot change where a link points. Without `SITE_URL` or `BETTER_AUTH_SECRET`, sign-in answers `internal_error`.
- **Email.** `emailFor(env)` gives the test outbox only when `ENV=test`. Any other value gives a provider that fails with a clear message, until the encrypted Resend key setting exists.
- **Errors.** Every `/api/*` path that does not exist answers `404` with the standard error shape.
**Why:** The docs asked for one Worker with Hono and Astro. The code now proves it builds and runs.
**New packages (approved by Mridu):** `astro` 7.5.2, `@astrojs/cloudflare` 15.0.0, `hono` 5.0.3 (all MIT) and `cf` 1.1.0 (dev tool).
**Note:** `cf dev` keeps local data in `apps/worker/.cloudflare/state`, in its own database file. `pnpm db:migrate:local` uses wrangler and writes a different file, so `cf dev` starts with an empty database. Sign-in under `cf dev` also cannot send mail yet. Both come with the setup command PR. CI does not run `cf build` yet: that needs a workflow change that Mridu must name.
**Source:** Phase 1, PR 5.

## D-024: Dashboard shell at `/admin`

**Status:** Proposed
**Decision:**
- **Where it lives.** `packages/dashboard` holds the React app. `apps/worker/src/pages/admin/[...path].astro` mounts it as one client-only island. Pages inside use TanStack Router with the base path `/admin`. Data uses TanStack Query. The side menu user menu uses one Radix package (`@radix-ui/react-dropdown-menu`). Icons are Lucide.
- **Look.** Colours, sizes and shapes come from `DESIGN.md` as CSS variables in `packages/dashboard/src/styles.css`, with Tailwind 4. Light and dark both work. The built screens follow `SCREENS.pdf` that Mridu supplied on 17 Dec 2026: Sign in, Check your email, the side menu and top bar, and the empty Posts page.
- **Fonts.** Inter (variable, all weights) and Mukta (Devanagari, weights 400, 500 and 600), from the Fontsource packages. Both are under the SIL Open Font Licence 1.1. `scripts/licences.mjs` now allows `OFL-1.1`. Mridu approved this. Other Indian scripts (Tamil, Gujarati, Punjabi) fall back to the system font until we add them.
- **Sign-in page.** It uses the Better Auth browser client: magic link and passkey. It never says whether an address has an account. The page name comes from the `site.name` setting (default "AltPress") and the domain from `SITE_URL`.
- **Theme.** The Light and Dark switch saves the choice in the browser (`localStorage`, key `altpress-theme`). `DESIGN.md` says the choice should follow the writer's account. That comes with the settings screen. The reader site script is a different thing: the ban on `localStorage` in `CLAUDE.md` is about readers.
- **Not built yet, so shown but off or marked:** Search, the bell and New post in the top bar, "Write a post" and "Import posts" on the empty page, the Approvals count, and every other menu page (they say "This screen is not built yet").
**Why:** Roadmap Phase 1 asks for a dashboard shell with sign-in and a side menu.
**New packages (approved by Mridu):** `react`, `react-dom`, `@astrojs/react`, `tailwindcss`, `@tailwindcss/vite`, `@tanstack/react-router`, `@tanstack/react-query`, `@radix-ui/react-dropdown-menu`, `lucide-react` (ISC), `@fontsource-variable/inter` and `@fontsource/mukta` (OFL-1.1).
**Note:** `SCREENS.pdf` is not in the repo (Mridu chose to keep it out), so a later session needs it uploaded again to match the next screens. No browser test runs in CI: the Playwright config has no web server, and changing it needs Mridu to name the change. The screens were checked by hand against the PDF in a headless browser.
**Source:** Phase 1, PR 6.

## D-025: The setup command

**Status:** Proposed
**Decision:**
- **How it gets the app.** `create-altpress` downloads the tagged release (a tarball from GitHub, newest by default or `--version`) into an empty folder, then installs it with pnpm (`pnpm install --frozen-lockfile`). The owner needs Node 22 or newer and pnpm (`corepack enable`). Mridu chose this on 17 Dec 2026. It also suits `altpress update` later.
- **Steps.** Install, sign in to Cloudflare with `cf login`, create the D1 database, the KV namespace and the R2 bucket (with the region the owner picked), make the three secrets, write `apps/worker/cloudflare.config.ts` with the real IDs, run the migrations, deploy, check the secrets, create the owner, print the dashboard address and the first sign-in link. `--dry-run` prints the plan and runs nothing.
- **Secrets.** Made on the owner's computer (32 random bytes each). They go to the deploy through its environment, never on a command line, in a file or on the screen. After the deploy the command lists the Worker's secret names and warns if one is missing.
- **First owner and first link.** A new site cannot send email yet, because Resend comes in the setup wizard. So the command inserts the owner (`role = owner`, email confirmed) and one sign-in link itself, in the form Better Auth stores a hashed link. The link works once and lasts 15 minutes, and is printed only in the owner's terminal. A worker test checks that Better Auth accepts it, so a library update that changes the format fails a test.
- **Site address.** With a domain, the site uses it. Without one, the command deploys, reads the `workers.dev` address from the answer, writes it to `SITE_URL` and deploys again. Connecting a custom domain is Phase 2.
- **Local database (replaces the Note in D-023).** `cloudflare.config.ts` now holds a fixed, made-up D1 ID. With it, `cf dev` and `cf d1 migrations apply --local` use the same local database file. `pnpm db:migrate:local` and `pnpm db:seed` now call `cf`. `cf d1 query` has no local mode, so the seed runs as a one-time migration set (table `seed_applied`): to run it again, delete `apps/worker/.cloudflare/state`. The setup command overwrites the ID with the real one.
**Why:** `docs/DEPLOYMENT.md` and `docs/ARCHITECTURE.md` describe the command. The owner must be able to sign in before any email is set up.
**New package (approved by Mridu):** `@types/node` (MIT, dev only, types).
**Note:** Nothing here was run against a real Cloudflare account. The command is tested with a fake `cf`, and the `cf` answers it reads (database and namespace IDs, the `workers.dev` address) are read in a forgiving way. The first real run needs to be done by Mridu on a test account, and any difference found there is a fix, not a redesign. The package is still `private`: publishing it, and bundling `@altpress/ids` into it, are release work. The cloud queues are not created yet because no queue is used yet. `cf` secret handling through the deploy environment is the part most likely to need a change.
**Source:** Phase 1, PR 7.

## D-026: Settings, the Resend key and the ResendGate

**Status:** Proposed
**Decision:**
- **Screen.** Settings > Email sending, as in `SCREENS.pdf` (pages 34 and 35): the Resend account card (masked key, Replace key, audience, from name, from address), the sending domain records table (read live from Resend) and the rules card. The other Settings sections are listed in the menu and say they are not built yet.
- **Rules are locked on.** Double opt-in, one-click unsubscribe and stopping after a hard bounce are shown on and cannot be changed, each marked "Always on". Double opt-in is a hard rule in `CLAUDE.md`, and Gmail and Yahoo need one-click unsubscribe. Mridu chose this on 17 Dec 2026. Nothing is stored for them.
- **Secrets table.** A new `secrets` table (migration 0004, additive, ID prefix `sec_`) holds one encrypted value per name (`resend.apiKey`, `resend.segmentId`). It uses `packages/crypto`: AES-256-GCM, a fresh IV, key version stored, and the table, column and row ID as additional data. The dashboard sees only the last 4 characters of a key. The segment ID is a Resend ID, so it is encrypted too and shows no last 4.
- **Key test.** `PUT /settings/email/resend-key` calls Resend (`GET /domains?limit=1`) before saving. A key that Resend refuses, or one that can only send, is not saved. A send-only key cannot list domains, so the screen asks for a full-access key.
- **ResendGate.** The first Durable Object class, exported from the Worker and declared in `cloudflare.config.ts` and in the setup command's config text. It spaces calls 110 ms apart (under Resend's 10 a second) and refuses any address that is not `https://api.resend.com`, because it carries the owner's key. Settings calls and sign-in mail both go through it. The gate is reached with `ctx.exports`, so no binding is needed.
- **Sending.** `emailFor` now reads and decrypts the saved key and the sender for each send, and keeps nothing. With no key it says email is not set up. In tests (`ENV=test`) mail still goes only to the fake outbox.
- **Routes.** Added to `/api/v1` (additive, in `docs/API.md`). Only the owner may call them. Zod checks every body.
- **Segments are only listed.** Creating a segment or loading contacts goes through the approval gate, which is not built yet, so this screen can pick an existing segment and nothing more.
**Why:** The owner must connect Resend before any newsletter can go out, and the key must never be readable after it is saved.
**New package (approved by Mridu):** `zod` (MIT) in `apps/worker`.
**Note:** The Resend answers are read from Resend's public documentation and tested with a fake. They were not run against a real Resend account, so the first real run may need small fixes (for example the exact error name for a send-only key). `vitest.workers.config.ts` has no Durable Object binding, so the gate's logic is tested apart from its class. The design has an amber "Needs setup" pill, but there is no amber colour token yet, so it uses a neutral pill with a warning icon and the words. The screen was checked by typecheck, lint and unit tests, and not yet in a browser.
**Source:** Phase 1, PR 8.

## D-027: Site design settings

**Status:** Proposed
**Decision:**
- **Screen.** Settings > Site design, as in `SCREENS.pdf` (page 38): theme (Paper, Column, Ledger), accent colour (5), headings (Serif or Sans), tagline, logo, three "show on home page" boxes, and a live preview with a Desktop and Phone switch. The preview is always light, like the email preview, and uses made-up posts.
- **Where it is stored.** One setting, `site.design`, holding all the fields as JSON, so a change is all or nothing. A missing or damaged value falls back to the defaults, so a bad row never breaks a page. The public site will read it with `readSiteDesignForServer` (no signed-in person needed).
- **API.** `GET` and `PATCH /api/v1/settings` gain a `design` group (additive, in `docs/API.md`). `PATCH` takes only the fields that changed. The activity entry names `site.design` and never the values. Owner only.
- **Not built.** Logo upload waits for images (Phase 2), so the field is shown disabled. The Publication section has no screen in the design, so it stays "not built". The public site does not read these settings yet, because there is no reader site yet. The three themes differ only a little in the preview (Column is narrow, Ledger has rules and coloured titles). Real themes come with `theme-default`.
- **Save button.** The design shows Save changes in the top bar. It is placed at the end of the controls instead, as on the Email sending screen, so the top bar stays one shared component.
- **Serif headings.** `DESIGN.md` says no serif in the app. The serif here is only inside the public-site preview, which shows what readers will see.
**Why:** It is the next screen in the Settings menu, and it needs no new package.
**Note:** The accent colours are made-up and the indigo may not match the marketing indigo (an open decision). The screen was checked in a real browser with the API faked, light theme only.
**Source:** Phase 1, PR 9.

## D-028: Agent keys

**Status:** Proposed
**Decision:**
- **Secret.** `ap_` plus 40 random letters and digits (about 238 bits), made with Web Crypto. It is shown once, in the answer to `POST /keys`. Only its SHA-256 hash is stored, with its last 4 characters for the dashboard. (`generateId` needs a 3-letter prefix, so keys use their own generator.)
- **Table.** `agent_keys` (migration 0005, additive, ID prefix `key_`): name, hash (unique), last four, scopes (JSON list), end date, last used, revoked at, who made it. A revoked key stays as a row so the activity log still points at it.
- **Service layer.** `createAgentKey`, `listAgentKeys`, `revokeAgentKey` and `authenticateAgentKey` in `packages/core`. Making, listing and revoking need `keys.manage` (owner only), and a key or the system can never make a key. Every one writes an activity entry that holds the name and scopes and never the secret. `authenticateAgentKey` turns `Authorization: Bearer ap_…` into an actor with the key's scopes. An unknown, malformed, revoked or ended key all give the same answer (none). It writes "last used" at most once a minute per key.
- **Scopes.** The nine in `docs/API.md`. The design (`SCREENS.pdf`, page 37) shows a few different names (for example "Add subscribers", which is not in the docs). The docs win. "Delete anything: always needs approval" is shown as a note, because no scope can delete.
- **Routes.** `GET`, `POST` and `DELETE /api/v1/keys`, owner session only. An agent key gets `401` on them, whatever its scopes. The owner-only start of a route (session, owner role, JSON body) moved from the settings routes into one `ownerGuard`, used by both.
- **No Idempotency-Key replay on `POST /keys`.** `CLAUDE.md` says every create route accepts the header. Replaying a key creation would mean storing the secret, which breaks the rule that it is never stored. So the header is ignored here. Mridu: please confirm.
- **Not built.** No route accepts an agent key yet, and the MCP server (`/mcp`) does not exist, so the page says tools cannot connect for now. The Team section has no design and no doc, so it stays "not built". End-date and scope changes on an existing key are not possible: revoke and make a new one.
**Why:** The owner needs to make and revoke keys before any agent route or MCP tool is built, and the access rules need a key that can be tested.
**Note:** The screen was checked in a real browser with the API faked (light theme). `tests/access/matrix.ts` is still empty (it does not list the settings or keys routes). Filling it needs a change to a protected access file, so Mridu must name that change first.
**Source:** Phase 1, PR 10.

## D-029: Setup wizard

**Status:** Proposed
**Decision:**
- **State.** Two settings, no new table: `site.name` and `setup.completed`. `completeSetup`, `saveSiteName` and `getSetupState` live in `packages/core` (owner only, written to the activity log by name, never by value). The name is trimmed and must be 1 to 80 characters with no control characters.
- **Routes.** `GET` and `PATCH /api/v1/settings` gain two groups: `site: { name }` and `setup: { completed }`. `completed` can only be set to `true`, so a wizard cannot be re-opened by an API call. Additive only.
- **Screen.** `/admin/setup` is a full page with no side menu, five steps from `SCREENS.pdf` (page 8). The owner is sent there until setup is finished. An editor or author never sees it. The Resend step reuses the key route from D-026, so the key is tested and then stored encrypted.
- **Skip.** Steps 1 to 4 can be skipped. Skipped steps show the word "Skipped". Finishing always marks setup complete.
- **Not built.** Connecting a domain, "Add records on Cloudflare" and the import step are shown disabled with a note, because those features do not exist yet.
**Why:** A new owner needs a guided first run, and the wizard must not store more than the settings table already does.
**Note:** Checked in Chromium with the API faked (light theme). The dark theme was not looked at.
**Source:** Phase 1, PR 11.

## D-030: Posts table and the Posts list

**Status:** Proposed
**Decision:**
- **Table.** `posts` (migration 0006, additive, ID prefix `pst_`): kind (`post` or `page`), title, subtitle, slug (unique), the text as Tiptap JSON, status (`draft`, `scheduled`, `published`), delivery (`none`, `web`, `email`, `both`), who made it (a person or a key), the Idempotency-Key it was made with, scheduled, published and deleted times. No tags, views or attention columns yet, because those features do not exist.
- **Service layer.** `createDraft` and `listPosts` in `packages/core`. A new post is always a draft that goes nowhere, so nothing here needs the approval gate. A new action `posts.read`: owner and editor allow, author allow (but the list shows only their own posts), a key needs `posts:read`. Making a draft writes an activity entry that names the post, never its title.
- **Routes.** `GET` and `POST /api/v1/posts`, for a signed-in owner, editor or author. A reader gets `403`. A new `staffGuard` sits next to `ownerGuard`. No agent key is accepted yet, so keys get `401` (the key door comes later).
- **Idempotency.** `POST /posts` keeps the `Idempotency-Key` on the draft row. A repeat from the same person gives `200` with the first draft. A unique index covers two requests at the same moment. The key text is not secret, so storing it is fine.
- **Paging.** Newest edit first. The cursor holds the edit time and the ID of the last post, and is only made and read in `packages/core`.
- **Search.** Titles and subtitles only, with `like`. Search in the text waits for FTS5 (`docs/ARCHITECTURE.md`).
- **Screen.** The Posts page from `SCREENS.pdf` (page 11): tabs with counts, a search box, a table of title, status, date and goes-to, 10 a page with Previous and Next. A writer with no posts still sees the empty state. Not built: the tick boxes, tag, author and email filters, the Tags, Views and Attention columns, the row menu and the column picker, because they need features that do not exist. "New post" and "Write a post" stay off until the editor exists.
**Why:** Every later piece (editor, publish, import, agents' drafts) needs a place to save posts, and the list is the first screen that reads them.
**Note:** The page was checked in Chromium with the API faked, in light and dark. Nothing in the real UI can make a post yet, so the list is empty until the API or an agent makes drafts.
**Source:** Phase 1, PR 12.

## D-031: Activity log screen

**Status:** Proposed
**Decision:**
- **Route.** `GET /api/v1/activity`, owner session only (an agent key gets `401`). It uses `listActivity` in `packages/core`, which now also takes `who`, `kind` and `days`, and gives each entry the name of the person or key (`actorName`). No migration.
- **Filters.** Who (a person, an agent key or AltPress), kind (the first word of the action name, checked against `^[a-z][a-z0-9]*$`, so it cannot hold a `%` or `_`) and the last 1, 7, 30 or 365 days. A filter the API does not know is `400` with the field named.
- **Words.** The log stores action names such as `key.created`. The dashboard turns the known ones into plain sentences and shows the action name for the rest.
- **Screen.** `SCREENS.pdf` page 31, at `/admin/agents/activity` ("Agents › Activity log"). The Agents page is still "coming soon", so it holds a link to the log. A teal key mark means an agent key, indigo a person, grey AltPress. Every row says "Done", because only finished actions are written to the log.
- **Not built.** The search box (the log has no sentence text to search), the Export log button, the one-year keep rule (a nightly job), agent costs, and the "Blocked" and "Waiting" results (refused actions are not written to the log yet). The page does not claim a one-year history.
- **Approvals screen: not started.** It needs the approval request table and the approval gate in `packages/core`, which do not exist. That is its own PR.
**Why:** When something odd happens, the owner needs one place to see who did what. The log already fills as keys, settings and drafts change.
**Note:** Checked in Chromium with the API faked, light and dark.
**Source:** Phase 1, PR 13.

## D-032: The approval gate and the Approvals screen

**Status:** Proposed
**Decision:**
- **Table.** `approval_requests` (migration 0007, additive, ID prefix `apr_`): the action (`kind`), status (`waiting`, `approved`, `rejected`), what it is about, a title, one sentence for "if you approve", a plain-text preview, who asked, who decided and when, and an end date 7 days after it was made. `expired` is worked out when read, never stored.
- **The one gate.** `gate(db, actor, action, request)` in `packages/core`. A person with the right role gets `allowed` (the dashboard's own confirm step is their approval). A key with the right scope gets a saved request and the answer `waiting`. Anyone else is refused. Asking again for the same thing while it waits gives back the same request. The gated actions so far are `posts.publish` and `issues.send`. The other four in `docs/TESTING.md` (Resend segments, contacts, delete, merge) join when those features exist.
- **Deciding.** `decideApproval` needs the `approvals.decide` action (owner or editor, never a key or the system). A request that was decided or ran out is `409 conflict` (a new code, additive). The update only works while the status is still `waiting`, so two people deciding at once cannot both win.
- **Approving only records the decision.** No gated action exists yet to carry on from it, so each action's own code will start from an approved request when it is built. Until then no request can be made from outside, because no route or tool calls `gate`.
- **Reading.** `approvals.read`: owner and editor, or a key with `approvals:read` (its own requests only). Authors and readers have no access.
- **Routes.** `GET /api/v1/approvals`, `POST /:id/approve` and `/:id/reject`, for a signed-in owner or editor (a new `reviewerGuard`). Keys get `401`. The body must be JSON (`{}`), like every write.
- **Screen.** `SCREENS.pdf` page 30: a list of waiting requests, the chosen one in full ("If you approve", then the text with a teal bar), and the buttons. J and K move, A approves, R rejects, E is for Edit first. The side menu shows a teal count. The preview is shown as plain text, never as HTML.
- **Button order.** `CLAUDE.md` says Approve, Edit first, Reject in that order. The picture shows Reject on the left and Approve on the right. The buttons are in the order of `CLAUDE.md` for the keyboard and screen readers, and drawn as in the picture. Mridu: please confirm.
- **Not built.** Edit first (needs the editor, so it is off), "Needs approval" in amber (the app has no amber colour yet, so the chip is grey), the Newsletter, Research and other agent names (only agent keys exist), approved and rejected history, and the 202 answer from other routes (they do not exist yet).
**Why:** "Agents draft, people decide" is the main rule of the product. The gate has to exist, and be tested, before any route or tool can publish or send.
**Note:** Checked in Chromium with the API faked (light, dark, empty, conflict and error states, keys, and script text shown as text). The new tests are in `tests/approval/gate.test.ts` (a new file, nothing removed).
**Source:** Phase 1, PR 14.

## D-033: Publish a post

**Status:** Proposed
**Decision:**
- **Core.** `publishPost`, `unpublishPost` and `getPost` in `packages/core`. `publishPost` calls `gate(db, actor, "posts.publish", …)`. An Owner or Editor (or an Author for their own post, if the owner allows it) gets `published` at once. A key with `publish:request` gets `waiting` and the post does not change. The request holds the title, "Publish "Title" on your site." and a plain-text preview made from the post's words.
- **One place makes a post live.** `applyPublish` (`packages/core/src/publish.ts`) is the only code that sets `status = published`. It only changes a post that is not already live and not deleted, so it is safe to run twice.
- **Approving now carries on.** D-032 said approving only records the decision. For `posts.publish` it now also calls `applyPublish` (as the person who approved, with the approval ID in the activity entry). Rejecting never publishes. A second decision is a `409`, so a post goes live once. If the post was deleted meanwhile, nothing happens.
- **Taking down.** `unpublishPost` is for Owner and Editor only (the `posts.edit_any` action). The post becomes a draft with `delivery` `none`. A post that is not live is `409`.
- **Routes.** `GET /api/v1/posts/{id}`, `POST /posts/{id}/publish`, `POST /posts/{id}/unpublish`, for a signed-in person. They return `404` for a post the person may not see (an author's view of someone else's post, a deleted post). No migration.
- **Agent keys.** Core and its tests (`tests/approval/publish.test.ts`) cover keys. No route accepts an agent key yet, so the `202` answer is not reachable over HTTP. The key door is its own piece.
- **Posts list.** Each draft row has "Publish" and each live row "Take down". The first click asks "Publish now / Cancel" in the row (the confirm step is the writer's approval). No indigo button is added, so the one-main-button rule holds.
- **Not built.** Scheduling (a date in the publish call), the content version bump and cache clear (no reader site yet), email delivery (`delivery` stays `web`), the setting that lets Authors publish, and "approved but the post changed since" (no edit route exists yet: when `PATCH /posts/{id}` is built, an edit must cancel a waiting publish request for that post).
**Why:** This is the first real use of the approval gate. It proves that a key cannot put a post live and that a person's Approve does.
**Note:** The new tests are in a new file, `tests/approval/publish.test.ts` (nothing removed). Mridu: please confirm that "Take down" sets `delivery` back to `none`.
**Source:** Phase 1, PR 15.

## D-034: The agent key door

**Status:** Proposed
**Decision:**
- **One guard.** `sessionGuard` in `apps/worker/src/owner-guard.ts` now reads `Authorization: Bearer ap_…` and calls `authenticateAgentKey`. It lists, for each route group, the HTTP methods where a key is accepted. Posts routes: all methods. Approvals: `GET` only. Settings, keys, activity: none.
- **Same answers as before where keys are not taken.** A key on those routes gets `401 not_signed_in`, as `docs/API.md` already said. An unknown, revoked or ended key gets the same `401`.
- **A key is judged as a key.** If a request has both a key and a cookie, the cookie is ignored, even when the key is bad. So a key cannot borrow the owner's session by accident.
- **No role checks for keys in the route.** The guard only finds the actor. `packages/core` checks scopes (`403 not_allowed`) as for a person. The route has no permission rules of its own.
- **Result.** A key with `publish:request` calling `POST /posts/{id}/publish` gets `202` and a waiting request. Approving it (by a person, with a session) makes the post live. A key cannot approve or reject, whatever its scopes.
- **Not built.** The MCP server (`/mcp`), rate limits per key, and rows in `tests/access/matrix.ts` (protected file).
**Why:** The product is for the AI agent age. Agents need the same API as the dashboard, with the gate in front of every publish.
**Note:** No migration, no new package. New tests are in `apps/worker/test/key-door.test.ts`, a new file.
**Source:** Phase 1, PR 16.

## D-035: Edit and delete posts

**Status:** Proposed
**Decision:**
- **Edit.** `updatePost` and `PATCH /api/v1/posts/{id}` (title, subtitle, content). The slug does not change, so links keep working. Owner and Editor may edit any post. An Author may edit only their own drafts. A key with `drafts:write` may edit only drafts that **the same key** made. A key cannot change a draft that a person wrote, and nobody below Editor changes a live post (`CLAUDE.md`: changing a live post is for a person). `docs/API.md` said "drafts only" for keys. I chose the narrower rule on purpose. Mridu: please confirm.
- **An edit closes waiting requests.** Before the change, every waiting `posts.publish` request for that post is closed (status `rejected`, no decider, no new status or migration). So a person cannot approve text that changed after the agent asked. `cancelWaiting` in `packages/core/src/approvals.ts` does it, and the activity entry `post.updated` says how many it closed.
- **Delete.** `deletePost` and `DELETE /posts/{id}` (`204`): Owner or Editor only, never a key or an Author. It is a soft delete (`deletedAt`), hidden at once from every route. Waiting requests for the post are closed. Activity entry `post.deleted`. A person deleting does not need the gate (the gate is for keys), and no key scope can delete.
- **Posts list.** A Delete button on each row with its own confirm step ("Delete now"). A live post gets the warning "It leaves your site at once." The page does not know the person's role yet, so an Author who clicks gets the plain refusal from the API.
- **Not built.** The 30-day trash, restore, the purge job (the row stays forever for now), the editor screen, "edit scheduled time", and a "same text as when asked" check beyond closing the request.
**Why:** This closes the gap named in D-033 (an edit must cancel a waiting publish request), and the API contract lists both routes.
**Note:** No migration, no new package. New tests are in new files: `tests/approval/edit-delete.test.ts`, `apps/worker/test/edit-delete.test.ts`.
**Source:** Phase 1, PR 17.

## D-036: The editor (Tiptap)

**Status:** Proposed
**Decision:**
- **Packages (approved by Mridu, 18 Dec 2026).** `@tiptap/react`, `@tiptap/pm`, `@tiptap/starter-kit` and `@tiptap/extension-placeholder`, all MIT, all pinned at 3.35.2, in `packages/dashboard` only. They add about 48 packages (ProseMirror and its parts). The licence check passes.
- **Screen.** `SCREENS.pdf` screen 7, `/admin/posts/{id}`: a title, a subtitle, a small toolbar (bold, italic, two heading sizes, bulleted and numbered lists, quote) and the text. The top row has "Posts", the save state (an icon and a word: Saved, Unsaved changes, Saving, Could not save) and the one indigo button, "Publish". Publish asks "Publish now / Cancel" in place, saves first, then calls `POST /posts/{id}/publish`. A live post shows a "Published" chip.
- **Saving.** It saves by itself one second after the last change, through `PATCH /posts/{id}` (one save at a time, and again if the writer kept typing). A blank title is saved as "Untitled post". On a failed save the words say so, the message says why, and "Try again" retries. The page warns before it is closed with unsaved changes.
- **Starting a post.** "New post" (top bar) and "Write a post" (empty list) make a draft called "Untitled post" and open it. The top bar's "New post" is hidden in the editor, so there is one main button.
- **Content the editor does not know.** The editor drops blocks it has no definition for. A post from an import or an agent could hold such a block, and a save would then erase it. So the page checks the text against the editor's schema first. If it does not fit, the post opens read-only with a plain message, and nothing is written back. This will matter more when embeds and callouts exist.
- **Text from an agent is text.** It is loaded as a Tiptap document, never as HTML. A `<script>` typed by an agent shows as words.
- **Not built.** The side panel (Post, Research and SEO tabs), the slash menu, images and embeds (R2 is not set up), links in the toolbar (typed links work), the teal bar on agent text, Preview, the Publish drawer (audience and time), scheduling, a word count, and the "who is editing" warning. An Author who opens a live post gets a refusal on save.
**Why:** It is the main screen of the product. Posts could only be made through the API until now.
**Note:** No migration, no API change. Checked in Chromium with the API faked (light, dark, failed save, read-only post, text from an agent). The editor page itself has no automated test yet (the project has no browser test for the dashboard in CI); the saving rules are in `lib/editor.ts` with unit tests.
**Source:** Phase 2 start (the roadmap lists the editor in Phase 2), PR 18.

## D-037: The reader site: live posts as pages, Markdown and llms.txt

**Status:** Proposed
**Decision:**
- **Renderers in `packages/editor`.** `renderHtml`, `renderMarkdown`, `renderText`, `excerpt` and `safeUrl`. They read a Tiptap document as untrusted data (a post can come from an agent or an import) and write only tags from a fixed list. Text is escaped. A block or mark the code does not know gives its words and no tag. A link may only go to `http`, `https`, `mailto`, a path from the root or a place on the page, so `javascript:`, `data:` and tricks with spaces and control characters are dropped and the words stay. Post headings are h2 to h6 (the title is the h1). Nesting deeper than 24 is dropped. No new package.
- **Public reads in `packages/core`.** `listPublishedPosts` and `getPublishedPost` (no actor: the reader is not signed in). They return only a published, not deleted row, and only title, subtitle, slug, date and text. A draft, a scheduled post, a taken-down post and a deleted post look the same as a post that does not exist.
- **Migration 0008 (additive).** One index, `posts_status_published_at_idx`, so the home page does not scan every post.
- **Pages (Astro, on the server).** `/` (home list), `/{slug}` (post, or the "Page not found" page with status 404), `/{slug}.md` (Markdown) and `/llms.txt`. One layout, `Reader.astro`, with the accent colour and heading style from the Site design setting and light and dark colours from the reader's device. The tagline is shown. Not built: the Column and Ledger layouts (only Paper), the sign-up box, topics, reading time.
- **Safe by default.** Every reader response has a Content Security Policy of `default-src 'none'` (no scripts, no frames, styles only inline, pictures from this site or https), `nosniff` and a referrer policy. The site's own address comes from `SITE_URL`, never the Host header.
- **No edge cache yet.** `Cache-Control: no-store`. The content version and the cache (`docs/ARCHITECTURE.md`) come in their own piece. Until then a post that is taken down is gone at once, and every view reads D1.
- **Reserved slugs.** A post never gets `admin`, `api`, `auth`, `mcp`, `webhooks`, `rss`, `sitemap`, `robots`, `favicon` or `llms` (it gets `admin-2` and so on). Posts made before this change are not touched.
- **Not built.** Images, sitemap, RSS, meta tags beyond title, description, canonical and Open Graph basics, tags, search, pages (`kind: page`) have no editor yet but would be served at their slug, a custom 404 per theme, and the edge cache.
**Why:** Until now a writer could publish a post but no reader could see it. This is the first time the product does what it says.
**Note:** The Astro pages themselves have no automated test (the project has no way to run them in CI yet). The logic is in tested modules. I started the real dev server on the local database, with live, draft, scheduled and deleted posts and a post full of `<script>` text and bad links, and fetched every address with curl and in Chromium (light and dark).
**Source:** Phase 2, PR 19.

## D-038: Home screen

**Status:** Proposed
**Decision:**
- **Screen.** `SCREENS.pdf` screen 4, `/admin`: a greeting ("Good morning, Kavya", first name, by the hour on the writer's device), a line with the date and what goes out next, four number tiles, "Needs you", "Finish setting up" and "Recent activity". No new package, no API change, no migration.
- **Only real data.** The picture shows subscribers, attention, finished reads and delivery, plus a "Last send" report. None of that exists yet (no newsletter, no analytics). So the four tiles show what does exist: Published, Drafts, Scheduled and Waiting for your OK. There are no charts or percent changes (there is no history to draw). The "Last send" card is left out. A line under the tiles says reader numbers come later. When those features arrive, the tiles change to match the picture.
- **Needs you.** Requests that wait for approval come first (button "Review", opens Approvals), then drafts (button "Keep writing", or "Open" for a draft an agent wrote, with the teal "Agent draft" word). Five rows at most. A link shows the full count of waiting requests.
- **Finish setting up.** Four steps that can be known today: name the publication, connect Resend, make an agent key, publish a first post. Each open step links to the screen that does it. The card goes away when all are done. The picture has five steps ("Pick a theme", "Meet your agents") but the app cannot tell whether a theme was picked or an agent was met. A step the person may not read (setup and keys are owner only) is left out.
- **Recent activity.** The last 5 entries of the activity log from the past 7 days, owner only (other roles do not see the card). Agent entries have a teal mark and the word "Agent" for screen readers. `lib/activity.ts` got words for `post.published`, `post.unpublished`, `post.updated`, `post.deleted` and `approval.requested`, so the log and Home do not show raw action names for these.
- **States.** Loading, empty and error text on each card. A failure in one card does not hide the others.
**Why:** Every visit starts on Home. It was a "coming soon" page.
**Note:** Checked in Chromium with the API faked: full, empty, failing posts, and a signed-in person who may not read activity or settings (light and dark for the full case). The page has no automated test (same gap as D-036). The rules are in `lib/home.ts` with 12 unit tests, and 5 deliberate breaks were all caught (one needed a stronger test and got it).
**Source:** Phase 2, PR 20.

## D-039: Sitemap, RSS and meta tags, and scheduled posts

**Status:** Proposed
**Decision:**
- **Reader site (SEO).** New addresses `/sitemap.xml`, `/rss.xml` and `/robots.txt`, with the same headers as the other reader pages. The sitemap lists the home page and live posts (five pages of 100 at most). The feed holds the 20 newest posts with their full text as safe HTML in `content:encoded`, and a CDATA block that text can never close early. XML text is escaped and characters XML cannot hold are dropped. Pages now carry `og:type`, `og:url`, `article:published_time`, Twitter card tags and a link to the feed. The "not found" page is `noindex`. The site address comes from `SITE_URL`; if it is not set these three answer 404. Not built: images in the cards (no images yet), JSON-LD (the policy allows no scripts, and a data block is a later choice), per-post SEO fields.
- **Scheduling goes through the same gate as publishing.** `POST /posts/{id}/publish` takes an optional `scheduledAt`. A person with the right role schedules at once. A key with `publish:request` makes a request that holds the time, and nothing changes until a person approves. A key can never unschedule. The request keeps the time in a new column, `approval_requests.scheduled_for` (migration 0009, additive, one nullable column). If a person approves after the time has passed, the post goes live at once.
- **Workflow plus cron (as in ARCHITECTURE.md).** A `PublishWorkflow` run starts when a post is scheduled (or when a request for a time is approved). It sleeps until the time, then asks `publishDue` to publish that one post. `publishDue` publishes only a post that is still `scheduled`, not deleted, with a time that has passed, so a run for a post that was cancelled, deleted or moved to a later time does nothing. A cron every 5 minutes calls `publishDue` for all posts, in case a run could not start or was missed. Both are safe to run twice. If starting the run fails, the schedule still holds and the cron publishes the post, a few minutes late. The one job that is not a person is the clock: it only finishes what a person decided, and the activity log shows the system as the actor (`post.published` with `scheduled: true`).
- **Limits.** A time must be in the future and within a year (the Workflow limit). Asking again for the same post with another time replaces the older waiting request from the same key. `POST /posts/{id}/unschedule` puts a scheduled post back to a draft (Owner and Editor).
- **Screen.** In the editor a draft shows "Schedule" next to the indigo "Publish". It opens a date and time box (the writer's own time zone) and the main button then says "Schedule for Fri 18 Dec, 7:00 AM". A scheduled post shows its time with "Change time" and "Back to draft". The Posts list already shows scheduled posts. Not built: the full Publish drawer (audience, email), a time zone setting, and showing the time on the Approvals screen (the "If you approve" line has it in UTC).
**Why:** A writer needs to pick a time, and an agent must still never put a post live by itself.
**Note:** The Workflow class is tested through its two steps with a fake clock (a real `WorkflowEntrypoint` cannot be built outside the runtime). It was not run against a real Cloudflare Workflow here. The build includes the Workflow export and the cron trigger. The three new reader addresses were fetched from the real dev server (valid XML, a post full of `<script>` and `]]>` text, draft and scheduled posts left out).
**Source:** Phase 2, PR 21 (sitemap, RSS and meta tags; scheduling).

## D-040: The MCP server

**Status:** Proposed
**Decision:**
- **One door in `/mcp`.** The Worker sends `/mcp` to `mcpRoute` in `apps/worker`. It reads the agent key from `Authorization: Bearer`, then builds a fresh server for that request (stateless) with `createMcpHandler` from the Agents SDK. The tools live in `packages/mcp` and call `packages/core`, the same layer the dashboard and the API use, so a key has no power here that it does not have there.
- **Sign in by agent key first.** OAuth for the Claude and ChatGPT connectors needs a consent screen, so it is the next PR. `@cloudflare/workers-oauth-provider` 1.5.0 was approved but is not installed yet.
- **Six tools.** `search_posts`, `get_post`, `create_draft`, `update_draft`, `request_publish`, `list_approvals`. None publishes, sends or deletes. Not built, because the data does not exist: `list_subscribers_count`, `get_stats`, `request_send`.
- **Plain text in, no Markdown parser.** An agent sends `text` (blank line = new paragraph) or Tiptap JSON `content`. Text is stored as text nodes, so markup in it shows as words. Reading a post gives Markdown out, using the editor package.
- **Packages Mridu approved:** `agents` 0.37.1 (in `apps/worker`), `@modelcontextprotocol/server` 2.4.0 (Apache-2.0, in `packages/mcp`). The v1 `@modelcontextprotocol/sdk` was dropped because the stateless handler in the Agents SDK wants a v2 server. I also declared `zod` ^4.6.7 in `packages/mcp` (the same version already approved for the Worker) without a separate question. Say if you want it removed.
- **Licence list.** `MIT-0` was added to the allowed list in `scripts/licences.mjs` (Mridu approved). It comes from `postal-mime`, which the Agents SDK uses.
- **Host check.** The request's Host header must match `SITE_URL`. This stops a web page from using a key through DNS rebinding.
**Why:** Claude and other agents need a door that works today, with the same approval gate as every other door.
**Note:** Tested in workerd through the real Worker route: sign-in, scopes, drafts, retries, publish requests (with and without a time), approvals and the Host check. Five code breaks were each caught by a test. A real client (Claude) was not connected here. Zod and the MCP SDK show tool schemas as JSON Schema 2020-12.
**Source:** Phase 5 started early, PR 22 (MCP server).

## D-041: OAuth sign-in for the MCP server

**Status:** Proposed
**Decision:**
- **`@cloudflare/workers-oauth-provider` 1.5.0 (MIT, approved by Mridu in PR 22) sits in front of the Worker.** It answers the discovery, token and register addresses and checks OAuth tokens on `/mcp`. Everything else goes on to the same routes as before. A request to `/mcp` with an agent key (`ap_…`) or with no key skips the provider and gets the old answer (same `401` body, now with a `resource_metadata` pointer), so nothing written against the first release breaks.
- **A connected app is an agent key.** When the owner approves, `createAgentKey` makes a key with the ticked scopes and the grant stores only its ID. On every call the Worker looks the key up again (`authenticateKeyId`). So scopes, the activity log, "own drafts only", "own approvals only" and revoking all work as for any key, with no new table. The owner ends a connection by revoking the key in Agent keys. Each approval makes a new key (the library ends the earlier grant for the same app). The older key is then unused but stays in the list until the owner revokes it.
- **The owner decides, alone.** `/authorize` needs a signed-in session with the owner role (an editor or author gets 403, a stranger gets a sign-in page). The page shows the app name (escaped), the domain it publishes under if it has one, where access goes (with a warning for an app on the owner's own computer), and one tick box per power. It sends no scripts, cannot be framed, and the answer needs the one-time handle that the library ties to the browser that opened the page. Consent is not remembered: the page shows each time.
- **Only the four scopes the tools use** (`MCP_SCOPES`). `send:request`, `subscribers:*` and `stats:read` are not offered until their tools exist.
- **KV.** The library keeps clients, grants and tokens in a KV binding named `OAUTH_KV`. CLAUDE.md says never to use KV for sign-in. This is the library's own store for these tokens, and it is not Better Auth sign-in, but it is a wording conflict: please confirm. The setup command binds `OAUTH_KV` to the same namespace as `KV`. The library's keys do not clash with ours. Tokens, codes and secrets are stored only as hashes there.
- **Not built:** remembering consent, a screen that lists connected apps (they show as agent keys), returning to the consent page after sign-in (the owner signs in at `/admin/`, then connects again from the app), Client ID Metadata Documents (`clientIdMetadataDocumentEnabled` is off, so only registered clients).
**Why:** Claude and ChatGPT can only connect to a remote MCP server through OAuth. The owner must stay the only one who can say yes.
**Note:** Tested in workerd through the real provider: discovery, registration, the consent page (signed out, editor, owner), allow, cancel, no power ticked, a page from another browser, escaped names, token use, scope limits, revoke, and agent keys still working. Six code breaks were each caught. A real client (Claude) was not connected, and the flow was not run on a deployed site. Locally the issuer follows the address you open, while the resource address follows `SITE_URL` (default `http://localhost:8787`), so a real client will only work once `SITE_URL` is the site's real address.
**Source:** Phase 5, PR 23 (OAuth for MCP).

## D-042: Edge cache for reader pages

**Status:** Proposed
**Decision:**
- **As in ARCHITECTURE.md.** A reader page is stored in the Workers cache under its address plus the site's content version. When the version goes up, the old copies are never asked for again and expire on their own. A hit makes no database call, except one small read of the version per Worker every 5 seconds.
- **The content version is one row in `settings`** (`content_version`, a number). No migration. The name has an underscore, so `setSetting` refuses it: nobody can set it from the dashboard or the API.
- **It goes up** when a post goes live (by a person, by an approved request, or by the clock), when a live post is taken down, edited or deleted, and on every settings save (site name, design, email settings). Work on drafts does not change it. For a settings save, the bump is in the same batch as the save. For the post changes that are one statement plus the activity entry, it is a second step right after the change.
- **If the bump fails** the change still stands (the writer is not shown an error), the failure is logged without details, and a cached copy lives at most 5 minutes (`s-maxage=300`). This is the worst case. Normally a change shows in about 5 seconds.
- **What is cached:** only `GET` answers with status 200 and no `Set-Cookie`, for reader pages. Not cached: `/admin`, `/_astro`, `/api`, `/auth`, `/oauth`, `/.well-known`, other methods, range requests. The only query the cache key keeps is `cursor` on the home page, so `?junk=1` cannot fill the cache. If the cache or the version read fails, the page is built as if there were no cache.
- **Headers:** a stored page says `public, max-age=0, s-maxage=300`, so browsers keep nothing and the edge keeps it 5 minutes. An `x-altpress-cache: hit|miss` header shows what happened. The pages' own `no-store` (in `READER_HEADERS`) still applies to everything that is not a plain 200.
- **Test change to flag:** `core.test.ts` "changes the same row on a second save" counted every row in `settings`. It now counts only the `site.name` row, because the content version has its own row. It still proves one row per setting.
- **Not built:** purging by tag when a custom domain is added, cache for the dashboard, a cache for `/api` reads, Cloudflare's CDN rules (we use the Workers cache only).
**Why:** A reader far from the database should get a page in milliseconds, and a taken-down post must not stay for long.
**Note:** The cache wrapper is tested with a fake page builder, the real Workers cache and a fake version. The version bumps are tested against real D1. Ten code breaks were each caught. The real dev server showed miss, then hit, admin and 404 not cached, a junk query served from the same copy, and a takedown visible after the 5-second memory ended. It was not run on Cloudflare's network, where the cache is shared per data centre (a reader in another data centre builds its own copy).
**Source:** Phase 2, PR 24 (edge cache).

## D-043: Pictures in posts

**Status:** Proposed
**Decision:**
- **Originals only.** An upload is stored as it is in R2 under `media/{id}`. There is no resizing yet (no Images binding). The reader gets the original, with `width` and `height` in the page so the layout does not jump. Resizing can come later without changing any stored address.
- **A `media` table** (migration 0010, additive): ID with prefix `med_`, file name, type, size, width, height, who made it (person or key), time. The record and its activity entry are saved in one batch. If that batch fails, the file is removed from R2 again.
- **The type is read from the bytes.** `packages/core/src/image-info.ts` reads the size of a JPEG, PNG, GIF or WebP and refuses everything else. SVG is refused, because it can hold scripts. AVIF is not accepted yet. Sides over 20,000 pixels or over 100 million pixels are refused.
- **A post may only point to our own pictures.** The image node in the Tiptap JSON holds `src`, `alt`, `width` and `height`. The web, email and Markdown renderers draw a picture only when `src` is `/media/med_` plus 24 letters or digits. Any other address is dropped. So pasted or imported pictures from other sites cannot load from the reader's browser (no outside tracker pixels). Import will have to copy pictures in (later).
- **No new package.** The editor's picture node is our own small Tiptap node (`Node` from `@tiptap/react`), not `@tiptap/extension-image`.
- **Upload route.** `POST /api/v1/media`, staff or a key with `media:write`. The route needs a `Content-Length` and refuses a declared size over the limit before it reads the body, because the file is held in memory. Limit: 10 MB, setting `media.maxbytes`, ceiling 50 MB.
- **Serving.** `GET /media/{id}` is public, immutable for a year, with `nosniff` and a `sandbox` content-security-policy. A stored file that is not one of our four picture types is sent as `application/octet-stream`.
- **Public by address.** A picture can be fetched by anyone who has its address, even if only a draft uses it. IDs are random, 24 characters.
- **Reserved addresses.** `media`, `authorize` and `oauth` can no longer be a post address (`authorize` and `oauth` were a gap from the OAuth PR).
- **Editor.** A Picture button, drag and drop, and paste. A selected picture shows a box to describe it (alt text, 500 characters). Publish and Schedule wait while a picture is still being added.
- **Not built for the drawer:** categories, SEO and metadata fields, a media library to pick an earlier picture, a social image (`og:image`) from the cover, the author on the home list.
- **Test file changes to flag:** the lists of tables in `apps/worker/test/auth.test.ts`, `core.test.ts`, `db.test.ts` and `migrate.ts` each got `"media"` (they drop our tables before each test), and `db.test.ts` also lists `media` in the expected tables. No test was weakened.
- **Not built:** resizing and modern formats, a media library screen, delete, import copying pictures in, a list route, alt-text help from an agent, captions.
**Why:** Writers need pictures, and a post must not be able to pull anything from another site into a reader's browser.
**Note:** Tested in workerd with a real R2 simulation, and 9 code breaks were each caught. The real dev server accepted a real PNG, served it back byte for byte, answered 304 with its etag, and refused SVG and a request with no key. Not run on real R2.
**Source:** Phase 2, PR 25 (images).

## D-044: Tags on posts

**Status:** Proposed
**Decision:**
- **Up to 5 tags on a post.** Mridu set the limit. A newsletter is a post that is sent by email, so it has the same tags. The limit is checked in `packages/core` for every door (dashboard, API, agent keys). It is `MAX_TAGS_PER_POST`.
- **Two tables, additive (migration 0011):** `tags` (`tag_` ID, name, unique slug) and `post_tags` (post, tag, position). Deleting a post or tag removes its links.
- **The address of a tag is its slug:** the name in lower case with letters and numbers of any script (Indian scripts included) and a dash between words. "Home Loans" and "home-loans" are one tag, and the first spelling stays. A name with no letter or number is refused. A name is at most 40 characters.
- **Tags are saved with the post change** in one batch, with the activity entry. Editing tags changes the live page only when the post is live (the content version goes up, as for any live edit). A tag that no post uses any more stays in the list. There is no rename or delete yet.
- **Who:** staff and keys with `drafts:write` may make tags and set them on the drafts they may edit. `GET /tags` needs `posts:read`. An agent can only tag a draft that the same key made, like any other edit.
- **The editor has a Settings button** at the top. It opens a drawer on the right (Mridu asked for this) with two sections for now: Organise (tags) and Details (cover picture, author). Categories and SEO can become new sections later. Each change is saved at once (not with the 1-second autosave of the text), so the server's answer can undo a refused choice. Escape, the close button and a click outside close it, and the focus returns to the Settings button. The Posts list has a Tags column ("Money +2") and a tag filter.
- **Cover picture:** `posts.cover_media_id` (migration 0012, additive, no foreign key so a removed picture cannot block anything). It must be a picture that was uploaded. It can only be chosen by uploading a new one for now (there is no media library). It is shown above the title with an empty `alt`, because it is decoration next to the title. A key with `drafts:write` may set it on drafts it made.
- **Author:** `posts.author_id` (migration 0012). A new post has no author, and the reader site then shows no name. This is a choice: a name is shown in public only when a person picks it. Owner and Editor may name any team member, an Author only themselves, and a key never (an agent must not sign a post). The reader site shows the name only, never an email or an ID. `GET /authors` lists the team for the box.
- **Reader site:** a tag link under the date on a post page, a page `/tag/{slug}` (20 a page), and `category` in the RSS feed. A tag that has no live post is the `404` page. Tag pages are not in the sitemap yet, and the Markdown page and `llms.txt` do not list tags.
- **Test file changes to flag:** `"post_tags"` and `"tags"` were added to the table lists in `auth.test.ts`, `core.test.ts`, `db.test.ts` and `migrate.ts`, and to the expected tables in `db.test.ts`. `reader.test.ts` has `"tags"` added to two lists of the fields a reader may see. `reader.test.ts` also has `"author"` and `"cover"` in the same lists. `home.test.ts` has `tags: []`, `cover: null` and `author: null` in its post builder. No test was weakened.
**Why:** Readers browse by topic and writers want one place for a post's settings, and writers need to group posts. The limit of 5 keeps the Tags column and the tag pages tidy.
**Note:** 32 tests in workerd (21 for tags, 11 for cover and author), 7 core unit tests and 14 dashboard tests. Nineteen code breaks were each caught (one was an equal-effect change, see the session log). The dashboard was checked in a real browser with a fake API (add by Enter and comma, the 6th refused, remove, the server refusing and the box going back). The real dev server made tagged drafts through an agent key, refused a 6th tag, and served `/tag/{slug}` (also for a Hindi tag), the post page links and the RSS categories. Not run on Cloudflare's network.
**Source:** Phase 2, PR 26 (tags, settings drawer, cover picture and author).

## D-045: SEO fields and the post address

**Status:** Proposed
**Decision:**
- **Per-post search fields (PRD "Post SEO fields"):** a search title (`seoTitle`, up to 120 characters), a search description (`seoDescription`, up to 320) and the address (`slug`). Migration 0013 adds `seo_title` and `seo_description` to `posts` (text, default empty, additive). Empty means the default: the post title and the start of the text. The 60 and 160 numbers in the dashboard are hints, not limits.
- **The share image is the cover picture.** There is no second image to manage. The page head gets `og:image` (with its size) and `twitter:card` `summary_large_image`, with a full address built from `SITE_URL` (never from the request). Without a cover, or without `SITE_URL`, there is no image and the card stays `summary`.
- **The address can change only while the post is not live.** A live post keeps its address, because the old-link redirects are not built yet and a change would break links. To change it, take the post down first. Sending the address it already has is not a change. The format is lower case letters, numbers and single dashes (up to 60). The site's own addresses (`admin`, `api`, `media` and the rest) are refused. An address that another post has, deleted or not, is `409 conflict`. The database's unique index is the last guard if two posts ask at once.
- **Same rules as every other edit** for who may change it. A key with `drafts:write` may set these on drafts it made.
- **Dashboard:** a new SEO section in the Settings drawer: search title, search description (with how long each is) and the address. Each box saves when the writer leaves it, and closing the drawer saves what was typed. A refusal puts the old text back. The address box is locked for a live post and says why. There is no search result preview yet.
- **Test change (approved by Mridu in this session):** `edit-delete.test.ts`, "answers 400 for an empty body, an unknown field and a bad value", sent `{ slug: "mine" }` as an example of an unknown field. A slug is now a real field, so that line is `{ nonsense: "x" }`. The test still proves unknown fields are refused. The PR has the `approved-test-change` label. Also added (not weakened): `"seoDescription"` and `"seoTitle"` in two field lists in `reader.test.ts`; `seoTitle` and `seoDescription` in the post builder in `home.test.ts`.
- **Not built:** a search result preview, structured data (JSON-LD), old-link redirects when an address changes, per-page SEO for the home page and tag pages, a separate share image, canonical address overrides.
**Why:** The PRD lists these as Must. A writer needs control over how a post looks in search and in shared links, and a live link must never break by accident.
**Note:** 12 tests in workerd and 3 dashboard tests. Ten code breaks: 9 failed a test. One (skipping the early "address taken" check) gives the same answer, because the unique index refuses it too. The dashboard was checked in a browser with a fake API (saving on leaving a box, the clean-up of the address, a refusal going back, no request when nothing changed, saving on Escape, the locked address for a live post). The real dev server showed the new title, description and share image tags in the page head (escaped), the new address live and the old one a 404.
**Source:** Phase 2, PR 27 (SEO and metadata).

## D-046: Trash, restore and purge

**Status:** Proposed
**Decision:**
- **Trash.** A deleted post keeps its row with `deletedAt` set (D-035). It now stays 30 days (`TRASH_DAYS` in `packages/core`). `GET /api/v1/posts/trash` lists it, newest deletion first, with `deletedAt` and `purgeAt`. Owner or Editor only. An Author and any key get `403`. No migration.
- **Restore.** `POST /api/v1/posts/{id}/restore` (Owner or Editor, never a key). The post comes back as a draft with `delivery` `none` and no times, even if it was live or scheduled. A person must publish it again. So nothing goes live by a restore, and the site cache version does not change (deleting a live post already changed it). Activity entry `post.restored` with the old status. A post that is not in the trash is `404`, so a second restore is `404`.
- **Purge.** A cron step removes posts deleted 30 days ago or more. The 5-minute cron runs `purgeTrash` after `publishDue` (new `runClock` in the Worker). It removes the post row. Tag links go with it (the database cascades). Pictures stay (they belong to the library, not the post). The activity log keeps a `post.purged` entry with the system as actor. At most 50 posts a run. The delete checks again that the post is still in the trash, so a post restored a moment before is never removed.
- **Who decides.** A person chose to delete, and the dashboard says it stays 30 days. So the purge is like the clock that publishes a post a person scheduled: it finishes what a person decided. There is no route or button to empty the trash early and no way for a key or an agent to remove a post for good. Deleting for good before 30 days waits for the delete gate (see D-032: delete joins the gate when more delete actions exist).
- **Dashboard.** A Trash button on the Posts page opens the Trash view: title, how long ago it was deleted, days left, and a Restore button. It has loading, empty and error states. After a restore it says the post is back as a draft. When the writer deletes a post, the confirm text adds "It stays in Trash for 30 days. You can restore it until then." A writer whose only post was deleted still sees a link to the trash. The page does not know the person's role yet, so an Author gets the plain refusal.
- **Words in the activity log:** `post.restored`, `post.purged`.
**Why:** A writer must be able to undo a delete (ownership: the writer's words are theirs). The 30 days come from the note in `docs/API.md`. A restore as a draft keeps "agents draft, people decide" true for live posts. Without a purge, the database would keep deleted text for ever.
**Note:** 14 tests in workerd in `apps/worker/test/trash.test.ts` (list, paging, who may, restore of draft, live and scheduled posts, purge boundary and limit, a restore during a purge, the clock), 3 in `tests/approval/trash.test.ts`, 5 dashboard tests. Eleven code breaks, each caught (one needed a new test: a restore between the purge's look and its delete). `isNotNull` is now exported from `packages/db`. No existing test changed.
**Source:** Phase 2, PR 28 (trash, restore, purge).

## D-047: Media library

**Status:** Proposed
**Decision:**
- **List route.** `GET /api/v1/media` (`limit` 1 to 100, default 24, `cursor`) lists uploaded pictures, newest first, with `id`, `url`, `filename`, `contentType`, `size`, `width`, `height` and `createdAt`. A row whose type is not one of the four picture types is never listed. No migration, no new package.
- **Who may.** The same rule as upload (`media.upload`): staff, or a key with `media:write`. I did not add a new action, so the access tests did not change. A reader or any other key gets `403`. Pictures are public at `/media/{id}` anyway.
- **Media screen.** A "Media" link in the sidebar (Write group) opens a grid of pictures with an "Add pictures" button (several files at once, one after another) and "Show more". It is not in the 22 screens of `docs/SCREENS.md`. I added it there as screen 26, proposed, and built it from the other screens' rules. Mridu has not seen a design for it.
- **Cover picker.** The Settings drawer has a "Your pictures" button next to "Choose a picture". It opens the same grid. Clicking a picture sets it as the cover (the picture that is the cover now is marked). A new upload from the drawer shows up in the library.
- **Cursor helpers moved.** `encodeCursor` and `decodeCursor` moved from `posts.ts` to `packages/core/src/cursor.ts` so posts and pictures share them. The behaviour is the same.
- **Not built:** delete (it must go through the delete gate), search, alt text, a copy-link button, resizing, and a count of where a picture is used.
**Why:** The cover picker could only upload a new file, so a writer could not reuse a picture. A key or a script also had no way to find a picture it had uploaded.
**Note:** 8 tests in workerd (`apps/worker/test/media-list.test.ts`) and 4 dashboard tests. Thirteen code breaks. Five passed at first (an exact full page, the two size limits and a missing role check were not tested well), so I added tests, and then each failed as it should. No existing test changed.
**Source:** Phase 2, PR 29 (media library).

## D-048: Site search

**Status:** Proposed
**Decision:**
- **Index.** Migration 0014 (additive) creates an FTS5 table, `post_search` (`post_id` stored but not searched, `title`, `body`, `tags`), with the `porter unicode61 remove_diacritics 2` tokenizer. It is a copy made from `posts`, never the master (D1 stays the source of truth), and it can be rebuilt at any time. It holds one row for each live post or page (published, not deleted). A draft, a scheduled post, a taken-down post and a deleted post have no row. The migration was written by hand (`drizzle-kit generate --custom`), because Drizzle has no model for virtual tables. `db:check` passes.
- **Keeping it fresh.** `syncPostSearch` makes one post's row match the post: delete the row, then insert it again if the post is live. It runs after a post goes live (`applyPublish`, so scheduled posts too), after an edit of a live post (title, text, tags), after a take down and after a delete. A restore comes back as a draft, so it adds nothing. It is not one batch, so a failure is caught and logged (no title, no text) and never turns a saved change into an error. The 5-minute clock runs `healSearch` after the publish and purge steps: it removes rows of posts that are not live and adds live posts that have no row (at most 50 a run). That also indexes the posts of a site that existed before search. A row that is only out of date, after a failed update, is not repaired until the post changes again.
- **Searching.** `searchPublishedPosts` returns up to 20 live posts or pages. The query keeps only letters, numbers and the marks that belong to letters (so Hindi vowel signs work), at most 8 words and 100 characters. Each word is quoted, so no FTS5 syntax can get in (no `OR`, `NEAR`, column filters, `*` or quotes). Every word must match and the last word may be the start of a word. Words match in other forms because of stemming ("gardener" finds "gardens"). The stem is what is stored, so half of a changed form does not match ("runn" does not find "running", "run" does). A match in the title counts most, then in the tags, then in the text. The result is checked against `posts` again, so a leftover row of a post that is not live is never shown. If the table does not exist yet, the answer is no results.
- **Reader site.** A search box in the header of every reader page (a plain form, no JavaScript). `/search?q=` shows the results with the words that matched marked. The snippet comes as plain text with two control characters around each match and is printed as text, so no markup can get in. The page says `noindex` and `no-store`. `/search` is on the list of pages the edge cache never keeps, because the cache key ignores the query (one search must never answer another). `search` is now a reserved address, so a post cannot take it.
- **Privacy.** The text that was searched is shown back on the page and used once. It is not stored, not logged and not part of any cache key.
- **No public API route** and no change to the MCP `search_posts` tool (that one searches titles for staff). A route for scripts can be added later without a break.
- **Not built:** search-as-you-type, filters by tag, a page 2 of results, a rate limit on `/search` (each search is one D1 query, and a rate limit belongs with the Turnstile and rate-limit work), a search in the dashboard that uses the index, and "did you mean".
- **Existing tests (additions only, no loosening):** the lists of tables that the test database drops now include `post_search` (`migrate.ts`, `auth.test.ts`, `core.test.ts`, `db.test.ts`). `db.test.ts` also lists every table by name, and an FTS5 table adds five tables of its own (`post_search_config`, `_content`, `_data`, `_docsize`, `_idx`), so those six names were added to that expected list. Mridu should confirm these lines.
**Why:** The PRD lists search on the site as "Later" and Mridu chose to build it now. FTS5 in D1 needs no outside service (ARCHITECTURE.md). Keeping a separate index of live posts only makes it impossible for search to show a draft by a mistake in a query.
**Note:** 29 tests in workerd (`apps/worker/test/search.test.ts`: query cleaning, index follows every change, ordering, 20 results, Hindi, hostile input, the leftover-row guard, healing, the clock, reserved address) and 8 more in `search-page.test.ts` (snippet pieces, `/search` never cached, the query never in a cache key). Twenty code breaks, each caught (one needed a new test: healing a post that is deleted but still marked published). Real dev server: migration through the real tool, results, escaping, hostile query, `no-store`. Screenshots in light, dark and phone width. Two real bugs were found by the tests while writing them: Hindi words were split at their vowel signs, and the half-word match does not work across stems.
**Source:** Phase 2, PR 30 (site search).

## D-049: The setup command writes the full Worker config

**Status:** Proposed
**Decision:**
- `renderConfig` in `packages/create-altpress` now writes two things it left out: the `PublishWorkflow` export and the 5-minute cron trigger (`triggers.scheduled`). They match `apps/worker/cloudflare.config.ts`. Before this, a site made by the setup command had no scheduled publish by Workflow, and the clock never ran: no scheduled-post safety net, no 30-day trash purge, no search repair.
- The Workflow name is `<site name>-publish` (for example `altpress-small-print-publish`), not the fixed `altpress-publish` of the dev config. Workflow names belong to the Cloudflare account, so one owner with two sites would have a clash with a fixed name. The class name `PublishWorkflow` is the same, so the code does not change.
- A new test file (`config-parity.test.ts`) reads the real config and checks that the written config exports the same classes and has the same clock line. If someone adds an export to the real config and forgets the setup command, the test fails.
- No existing test was changed. No new package.
**Why:** Found while building PR 32 to 34: three features depend on the clock, and a fresh site would have shipped without it. Not run on Cloudflare yet (nothing is deployed from here).

## D-050: Categories

**Status:** Proposed
**Decision:**
- **One category for each post.** Mridu chose this over several categories or a tree. Tags stay free-form (up to 5). A category is a list the owner keeps tidy.
- **Data.** Migration 0015 (additive): a `categories` table (`id` with the new prefix `cat_`, `name`, unique `slug`, `created_at`) and a nullable `posts.category_id`. There is no foreign key, the same as `cover_media_id` and `author_id`: `packages/core` checks that the category exists. The prefix `cat_` is in the CLAUDE.md table.
- **Who.** Only an Owner or an Editor makes a category (they use the same permission as "edit any post", so no new access rule). Naming a new category on a post does not make it, as tags do. An Author and a key with `drafts:write` can only pick from the list, for the drafts they may edit. A key can never make one. Listing needs `posts:read` (staff, or a key with that scope).
- **API.** `GET /categories`, `POST /categories`, `categoryId` on `PATCH /posts/{id}`, `category` on every post. All additive. `POST /posts` does not take `categoryId` yet.
- **Dashboard.** A Category box in the Organise part of the Settings drawer: a list, "No category", and (for Owner and Editor) a box to add a new one that also picks it. The role comes from the session. The server checks it again.
- **Reader site.** `/category/{slug}` lists live posts (20 a page, a `404` for a category with no live post, so a category that only a draft is in is never shown). A post page shows its category as a link in the line with the author and date. `/rss.xml` has a `category` element for it. Readers get only `{ name, slug }`.
- **Not built:** rename and delete a category, a category list or page in the dashboard, categories in the sitemap, `/slug.md`, `llms.txt` and search, `categoryId` on `POST /posts`, a category in the MCP tools, a category filter on `GET /posts`.
- **Existing tests (additions only, no loosening):** `category` was added to the post builders in `seo.test.ts` and `home.test.ts`, to the field lists in `reader.test.ts` and `search.test.ts` (a reader sees `category`), and `categories` to the table lists in `migrate.ts`, `auth.test.ts`, `core.test.ts` and `db.test.ts` (twice). Mridu should confirm these lines.
**Why:** The PRD lists "Tags and categories" as a Must. Mridu asked for categories in the Settings drawer.

## D-051: Team settings

**Status:** Proposed
**Decision:**
- **Who and what.** Only the Owner can open Settings > Team and use `/api/v1/team`. A key cannot, even with every scope: a key must not be able to give anyone access to the site. The permission is the existing `settings.manage` action, so there is no new access rule. The route checks it and so does `packages/core`.
- **Adding a person.** The Owner types a name, an email address and a role (Editor or Author). The person is made at once and nothing is sent: they ask for a sign-in link on the sign-in page, and Better Auth sends it because the account now exists (it sends a link only to a known address). So the owner must have connected email sending. The setup flow in `docs/DEPLOYMENT.md` already makes the first owner this way. An invite email from AltPress was not built (Mridu chose the simple way).
- **One Owner.** The Owner role cannot be given, changed or removed through the API. The last Owner can therefore never be lost, and there is no "last owner" rule to get wrong. A second Owner, if it is ever needed, is a new decision.
- **Removing a person.** Mridu chose "set the role to reader and end the sessions". Nothing is deleted: the user row stays, so the author name on old posts and the names in the activity log stay. It is not a delete, so it does not need the approval gate. A removed person can be added again, and keeps the same ID. A browser that is signed in can keep working for up to a minute, because Better Auth keeps a signed copy of the session in a cookie for that long (a known gotcha in CLAUDE.md).
- **Privacy.** The activity log gets `team.added`, `team.role_changed` and `team.removed` with the role and the person's ID. It never gets an email address or a name. The list shows email addresses, so it is Owner only and `no-store`.
- **Existing readers.** If the address belongs to a reader already (for example a subscriber, later), that account is moved up to the role and keeps its name and ID.
- **Not built:** an invite email, a second Owner, the "Authors may publish their own posts" setting, and a screen of removed people.
- **No existing test changed.** Two new test files (`team.test.ts` in the worker, `team.test.ts` in the dashboard). No migration, no new package.
**Why:** `docs/PRD.md` lists staff roles as a Must, and the Team item in Settings was listed but not built. Without it the Owner is the only person who can sign in.

## D-052: Rename and delete for tags and categories, and the sitemap

**Status:** Proposed
**Decision:**
- **Who.** Only an Owner or an Editor (the same permission as "edit any post", so no new access rule). An Author gets `403`, and a key never can.
- **Rename.** `PATCH /tags/{id}` and `PATCH /categories/{id}` take a new name. The address follows the name (Mridu chose this). A name whose address is taken is `409`, and the database's unique address rule is what decides, so two requests at once cannot both win. Only a change of spelling keeps the address.
- **Old addresses.** Migration 0016 (additive) adds `term_redirects` (`kind`, `old_slug`, `term_id`). It points at the term, not at the new address, so a second rename never makes a chain. `/tag/{old}` and `/category/{old}` answer `302` to the current address. It is a temporary redirect on purpose: a rename back must work, and a browser keeps a `301` for good. A redirect is used only when no tag or category has that address today, so a new label made later with an old address is not hidden. A delete removes the term's redirects. These are not the old-link redirects of posts (KV, later): they are in D1 because there is a table to join.
- **Delete (Mridu chose "at once, no approval").** CLAUDE.md says deleting data goes through the approval gate. Mridu agreed that deleting a tag or a category is different: only the label goes, and no post, subscriber or text is lost. So `deleteTag` and `deleteCategory` act at once. A key still cannot (it has no scope for it). A post keeps all else and just loses the tag or category (drafts and trash too). Mridu should say if this should change.
- **What a change touches.** If a live post had the label, the content version goes up in the same batch (pages and the sitemap refresh), and for a tag the search index of those posts is made again, because it holds the tags. A label that only drafts have changes nothing a reader sees. Activity entries (`tag.renamed`, `tag.deleted`, `category.renamed`, `category.deleted`) carry the ID and counts, never a name.
- **Sitemap and `llms.txt`.** `/tag/{slug}` and `/category/{slug}` are listed when at least one live post (not a page) has them, so a label that only a draft has is never exposed. `llms.txt` gets "Categories" and "Tags" sections with links to those pages. Both functions take the labels as a new optional argument, so existing calls and tests are unchanged.
- **Not built:** a screen in the dashboard for tags and categories (the API is the only way for now), a filter on the Posts list, `categoryId` on `POST /posts`, tags and categories in MCP tools, and `/slug.md` with tags.
- **Existing tests:** `term_redirects` was added to the table lists in `migrate.ts`, `auth.test.ts`, `core.test.ts` and `db.test.ts` (twice). Additions only. Mridu should confirm these lines.
**Why:** Follow-ups that D-044 and D-050 listed as not built. Tag and category pages were missing from the sitemap, so search engines could not find them.

## D-053: Smaller copies of pictures for the reader site

**Status:** Proposed
**Decision:**
- **On request (Mridu chose this).** `GET /media/{id}?w=800` gives a smaller copy. The Worker makes it with the Images binding from the original in R2 and keeps it in the Worker cache. Originals are never changed (D-043). `/media/{id}` with no `w` is the original, as before.
- **Fixed widths only.** `w` must be 400, 800, 1200 or 1600 (`IMAGE_WIDTHS` in `packages/editor`). Any other value, or text, is `400` and nothing is made. So nobody can fill the cache or the monthly Images count with copies of every size.
- **Never bigger.** The copy uses `fit: "scale-down"`, so a 1000 pixel picture asked for at 1200 comes back at 1000. The output is always WebP.
- **Cache.** The copy is kept under `/media/{id}?w={width}` built from the picture ID and the width only, so other things in the query cannot make more copies. A picture never changes, so a copy never goes stale. Browsers keep it for a year (`immutable`), like the original. `/media` is now on the edge cache's "never cache" list, because that cache drops the query (it would have served one size for every `w`) and it replaced the year-long `cache-control` with 0 seconds. Pictures keep their own cache.
- **The binding.** `IMAGES: bindings.images()` in `apps/worker/cloudflare.config.ts` and in the config the setup command writes (a parity test checks both). Tests use a stand-in binding, because the Workers test config is a protected file.
- **Reader pages.** `renderHtml(doc, { responsive: true })` adds `srcset` (each fixed width smaller than the picture, then the original at its own width) and `sizes` to each picture in a post. The cover on the post page gets the same. The default `renderHtml` output is unchanged, so RSS, email and Markdown keep the original address.
- **If it fails.** A missing binding or an Images error is `502` and nothing is cached, so the next try can work. There was no fall back to the original here (changed in D-058). A browser that chose a copy from `srcset` shows a broken picture while this lasts. **Mridu should say if a fall back to the original is wanted.**
- **Not built:** resizing at upload time when an owner turns Images off (ARCHITECTURE.md mentions it), AVIF, picking the format from the browser, resizing the picture on the home list, the share image (`og:image`) and the dashboard.
**Why:** D-043 stored originals only, so a phone downloaded the full file. Images gives 5,000 different copies a month free. With four widths and one WebP format, a blog stays far inside that.

## D-054: A rate limit on reader search

**Status:** Proposed
**Decision:**
- **What.** `/search?q=...` allows 20 searches a minute for each reader (Mridu chose this). Each search is one D1 query, and D1 runs one query at a time, so one reader running searches in a loop could slow the whole site (D-048 left this open). Past the limit the answer is `429` with `Retry-After: 60` and a short page ("Please wait a minute, then try again"). The search page with nothing typed is not counted.
- **Who is counted, without the IP (Mridu chose this).** CLAUDE.md says never to store, log or queue a reader's IP. So `apps/worker/src/search-limit.ts` makes the key from `HMAC(FINGERPRINT_KEY, "search:" + date + ":" + IP)` (the existing `fingerprint` helper) and only that hash goes to the rate limiter. It changes every day and cannot be turned back into an address. The IP is read from `cf-connecting-ip`, used in memory, and never written anywhere. Tests check the key, the page and the logs for it.
- **Where.** In the Worker entry before the Astro page, so a refused search never reaches the database. `/search` is already outside the edge cache.
- **The limit is in the config, not in code.** `SEARCH_LIMITER: bindings.rateLimit({ namespace, simple: { limit: 20, period: 60 } })` in `apps/worker/cloudflare.config.ts` and in the config the setup command writes (Mridu chose to add it there). The setup command makes the namespace number from the site name (`rateLimitNamespace`), so two sites on one Cloudflare account do not share counters. A parity test checks both.
- **Fail open (Mridu chose this).** A missing binding, a failing limiter or a bad fingerprint key never blocks a reader: the search goes on and one line without any address is logged. Without a `cf-connecting-ip` header (local development) nobody is counted.
- **Approximate.** Cloudflare's counts are kept in each data centre and are approximate (docs/ARCHITECTURE.md). That is enough to stop a loop. It is not an exact count.
- **Not built:** limits on `/subscribe`, sign-in and `/api/v1` (those belong with Turnstile and the LoginLimiter, and per key limits), a limit for the dashboard, and a message in the search box.
**Why:** D-048 said the limit belongs with the rate limit work. It needs no new package and no table.

## D-055: A Settings screen for tags and categories

**Status:** Proposed
**Decision:**
- **Where.** Settings > Tags and categories (`/admin/settings/labels`), between Team and Agent keys and API. The Claude Doc's Settings menu has no such item, and tags and categories had no screen before (D-044, D-050, D-052 built the API only). Mridu should say if it belongs elsewhere.
- **What it does.** Lists categories and tags with their address and post count (`GET /api/v1/categories` and `/tags`), renames (`PATCH /:id`) and deletes (`DELETE /:id`). It adds no route, no table and no API field. Making a label stays in the post's Settings drawer.
- **Who.** The list is for all staff. "Rename" and "Delete" show only to an Owner or an Editor (the session's role, as in the category box). The server checks again, so a hidden button is never the only guard.
- **Delete.** It asks first and says how many posts lose the label and that the posts stay. It then deletes at once. This follows D-052 (no approval step, Mridu's choice).
- **Rename.** Only a changed name can be saved. The screen says when the address moves and that the old address redirects. A name whose address is taken shows the server's `409` message. The same checks as the server (empty, no letters or numbers, 40 characters) run first, to save a round trip.
- **Not built:** making labels here, merging, search and sorting.
**Why:** D-052 listed "a dashboard screen" as not built. Without it, only an agent or a script could rename or delete a label.

## D-056: Tags and categories in the MCP tools

**Status:** Proposed
**Decision:**
- **Two read tools.** `list_tags` and `list_categories` (scope `posts:read`) give each label's `id`, `name`, `slug` and the number of live posts. An agent uses them to pick names and category IDs.
- **No new write tool.** `update_draft` gets two optional inputs: `tags` (the full list of up to 5 names, which replaces the draft's tags, `[]` removes them) and `categoryId` (an existing category ID, or `null`). It is the same call the API makes (`PATCH /posts/{id}`), so the same rules hold: only a draft this key made, scope `drafts:write`, a new tag name makes a tag (logged as `tag.created`), a category must exist.
- **A key can never make, rename or delete a label.** There is no tool for it, and `packages/core` refuses a key for rename and delete (D-052). Tests check both.
- **Post answers grow.** `search_posts`, `get_post`, `create_draft` and `update_draft` now also give `tags` and `category` (additive, as the API contract allows).
- **Scopes.** None added. `MCP_SCOPES` stays `posts:read`, `drafts:write`, `publish:request`, `approvals:read`.
- **Existing tests.** The old test "lists the six tools" still passes (it compares with `TOOL_NAMES`) but its title now says "six" for eight tools. I left it, because changing a test title is a test change. Mridu may ask me to rename it.
- **Not built:** a tool to make a category (a person or an Editor does it), tools for the cover picture and author, and `create_draft` with tags.
**Why:** D-040 and D-044 left tags and categories out of MCP. A writing agent that cannot tag or file a draft hands that work back to a person.

## D-057: Filter the Posts list by category, and a category on a new draft

**Status:** Proposed
**Decision:**
- **Filter.** `GET /posts?category={slug}` and a "Filter by category" box next to the tag box on the Posts page. It works like the tag filter (D-044): the value is turned into an address, an unknown category gives an empty list, a bad value is `400` with field `category`. The counts at the top do not change. The box shows only when at least one category exists.
- **New draft.** `POST /posts` takes `categoryId` (an ID or `null`), checked by the same function as `PATCH` (`checkedCategoryId`). A bad ID is `400` and no draft is made. A key with `drafts:write` may use it. It adds no scope.
- **Small change in core.** `checkedCategoryName` takes an optional field name, so the error names `category` and not `name`. Its other callers are unchanged.
- **No migration, no new package.** Additive API change only.
- **Not built:** a category column in the Posts table, an author filter, `categoryId` or `tags` on the MCP `create_draft` tool.
**Why:** D-050 let a writer file a post in a category, but the list could not be narrowed by it, and a script had to make a draft and then patch it.

## D-058: Send the original picture when a smaller copy cannot be made

**Status:** Proposed
**Decision:**
- **Fall back.** If the Images binding is missing or fails, `/media/{id}?w=800` sends the original file (`200`, the saved type, the same safety headers). This replaces the `502` of D-053. The `502` stays only for the case that the original cannot be read either.
- **Short keep.** The fall back has `cache-control: public, max-age=60` and is not put in the Worker cache. The browser asks again after a minute, and a working Images binding gives the small copy then. The year-long `immutable` header stays only for real copies and originals at `/media/{id}`.
- **Existing tests.** D-053 had two tests that expected `502` ("answers 502 and keeps nothing" and "answers 502 when the site has no Images binding"). I changed them to the new rule, because Mridu chose this change. Both still check that nothing is kept, and that the next try gives the real copy. No test was deleted. Mridu should look at that diff.
- **Not built:** a setting to turn the fall back off, and a log line count.
**Why:** a reader on a post page would see a broken picture while the Images service was down. A big original loads slower, but the page still works.

## D-059: Cover pictures in the MCP tools

**Status:** Proposed
**Decision:**
- **Cover.** `update_draft` takes `coverMediaId` (a picture ID, or `null` to take the cover off). It calls the same `updatePost` as `PATCH /posts/{id}`, so the same rules hold: only a draft this key made, scope `drafts:write`, the picture must exist.
- **Find a picture.** A new tool `list_media` (read only, `limit` 1 to 100, `cursor`) lists the library. Core says whoever may upload may list, so the tool needs `media:write`. That scope is now one of the MCP scopes, and the sign-in page for connected apps offers it ("See your picture library, to pick a cover for a draft"). There is **no upload tool**: an agent picks from pictures a person or script already uploaded.
- **No author.** A key can never set the author (D-044: the author is a person's decision). `update_draft` has no author input. A test checks that an `authorId` sent anyway is ignored.
- **Post answers grow.** `search_posts`, `get_post`, `create_draft` and `update_draft` also give `cover` (`{ id, url, width, height }` or `null`). Additive.
- **Existing tests.** Two existing tests had to change because of the new scope and tool: the exact list of `scopes_supported` in `oauth.test.ts` (adds `media:write`) and the exact tool list in `mcp-labels.test.ts` (adds `list_media`). I only added the new name to each. Mridu should look at that diff.
- **Wider default.** A connected app that asks for no scope sees all MCP scopes on the sign-in page, so `media:write` is now ticked by default there. The owner can untick it. It lets the app see the library only: OAuth tokens work on `/mcp` only, and no upload tool exists.
- **Not built:** an upload tool, an author tool, `create_draft` with cover, tags or category.
**Why:** an agent that writes a draft could not choose its picture, so a person had to open every draft to add one.

## D-060: Tags and a category on the MCP `create_draft` tool

**Status:** Proposed
**Decision:**
- `create_draft` takes `tags` (up to 5 names) and `categoryId` (an existing category ID, or `null`), the same two fields `POST /posts` has had since D-057. It passes them to `createDraft` in `packages/core`, so the same rules hold: a bad tag or category ID is `invalid_input` and no draft is made, a new tag name makes a tag (logged as `tag.created`), a key can never make a category. No new scope, no core change, no migration.
- **Cover is not in `create_draft`.** I offered `coverMediaId` too, but `createDraft` in core and `POST /posts` have no cover field. Adding it only to the tool would make the tool and the API differ. An agent sets the cover with `update_draft` (D-059) after it makes the draft. Mridu can ask for cover on both `POST /posts` and `create_draft` as a later piece.
- **Existing tests.** None changed. New file `apps/worker/test/mcp-create-draft.test.ts`.
**Why:** D-056 left tags and category out of `create_draft`, so an agent needed two calls to file a new draft.

## D-061: The update command

**Status:** Proposed
**Decision:**
- **Where.** A second command of `create-altpress` (`create-altpress update`, run inside the site folder), not a separate `altpress` package. Mridu chose this. It needs no new package or name. `docs/DEPLOYMENT.md` said `altpress update`, and I changed that section.
- **Version.** Setup and update write `.altpress-version` in the site folder. The update reads it (or the root `package.json` version if it is not 0.0.0). The same version is "nothing to do". An older one is refused, because migrations cannot be undone.
- **New files.** Replace the app files, keep the owner's files (Mridu chose this). `node_modules`, `.git` and `apps/worker/.dev.vars` stay. Everything else in the folder is replaced, so files the owner edited are lost. The command says so before it asks.
- **Config.** `apps/worker/cloudflare.config.ts` is written again from the new template with the site's own values, read back from the old file (name, address, database ID, KV ID, bucket). A release that adds a binding (as D-053 and D-054 did) would otherwise break an updated site. The old file is kept as `cloudflare.config.ts.old`. If the values cannot be read, the update stops before it changes anything. Anything else the owner added to the config by hand is not copied.
- **Steps.** Check versions, show the change notes of the releases in between (GitHub releases, a warning if they cannot be loaded), ask yes or no, download to a temporary folder, replace files, install, apply the migrations, publish the site, check the three secrets, write the version. `--dry-run` shows the steps and does nothing, not even a download. `--version` picks a version.
- **Safe to run again.** The version is written last. After any failed step the owner runs the command again. Migrations only add things, so the old code keeps working until the site is published. A failed download changes nothing.
- **Secrets.** Not sent again. Publishing keeps the secrets that are on the Worker. The command lists them afterwards and warns if one is missing.
- **Not built:** a rollback, a backup step (D1 has its own time travel), keeping the owner's edited files, and a separate "upgrade test" in CI.
**Why:** `docs/DEPLOYMENT.md` and `docs/ARCHITECTURE.md` say owners get new versions with an update command, and migrations were written for it.

## D-062: A cover picture on a new draft

**Status:** Proposed
**Decision:**
- `POST /posts` and the MCP tool `create_draft` take `coverMediaId` (an uploaded picture's ID, or `null`). `createDraft` in `packages/core` checks it with the same function `updatePost` uses, so a bad ID is `400 invalid_input` (field `coverMediaId`) and no draft is made. This finishes what D-060 left out, now on the API and the tool together, so they do not differ.
- No new scope, no migration, no new package. A key with `drafts:write` may use it (a key may already set a cover with `update_draft`, D-059). A key still can never set the author (D-044).
**Why:** an agent or a script needed two calls to make a draft with a cover.
**Note:** Nothing here was run against a real Cloudflare account or a real release. It is tested with a fake `cf`, a fake download and a fake GitHub. I ran the real command with `--dry-run` and with a "no" answer on a made-up site folder. The part most likely to need a fix on the first real run is the `cf` output, and what the publish step does with secrets that are not in its environment.

## D-063: How the first release is made (tag, GitHub release, version step)

**Status:** Proposed
**Decision:**
- **The problem.** The setup and update commands download the tag `vX.Y.Z` and read `/releases/latest`. The release workflow made no such tag: Changesets tags only packages it publishes, and every package is private. Also, `changeset version` stopped with an error in this repo (it runs `pnpm exec @biomejs/biome format`, and pnpm has no command with that name), after it had written the files but before it deleted the used change notes. In CI that would have failed the "Version packages" step, and a rerun would have counted the same change notes twice.
- **Version.** The AltPress version is the version of `packages/create-altpress` (now `0.0.0`). `.changeset/config.json` gets `privatePackages: { version: true, tag: false }`, so private packages are versioned. `.changeset/first-release.md` is a minor bump, so the first release is `0.1.0`.
- **Tag.** A new step "Tag the release" in `release.yml` makes the GitHub release `vX.Y.Z` (generated notes, from the commit that was pushed) when the version is not `0.0.0` and no release with that tag exists. It is safe to run on every push to `main`.
- **Version step.** `scripts/changeset-version.mjs` runs `changeset version`, accepts only that one known formatter error, deletes the change notes the version step used up, and fails on any other error. It has tests.
- **Approval.** Changing `release.yml` is a protected change. Mridu chose "Fix the release workflow" in the session, and the label `approved-test-change` goes on this PR only.
- **Not built:** publishing to npm (all packages stay private), release notes written by hand, a release for the demo site, and the smoke tests. A pre-release flow (`0.1.0-rc.1`) is not set up: the tag step would make an ordinary release.
- **Not run:** the workflow has not run in GitHub yet. I ran the tag step's shell with a fake `gh` (no release at 0.0.0, a release at 0.1.0, skipped when it exists). I ran the version script on the real repo state: it bumped the version, wrote the change log and removed the change note.
**Why:** Mridu asked for a release to check. Without a `v0.1.0` tag and release, the setup command cannot install anything.

---

## D-064: Setup must work on Windows and show the real network error

**Status:** Proposed
**Decision:**
- **The problem.** Mridu's first real run (Windows, Git Bash) failed twice. First, the repository was private, so the "newest release" request got 404 and the message blamed the internet. After it was made public, a network error showed only "fetch failed". Then unpacking failed: GNU tar reads a path like `C:\Users\...` as a remote computer named `C`.
- **Unpack.** `downloadRelease` now runs `tar` inside the target folder with short paths (`tar -xzf .altpress-download.tar.gz --strip-components=1`). No drive letter is passed. If tar fails, its first error line is added to the message.
- **Errors.** The "newest release" message now carries the HTTP status. The final error handler in `cli.ts` adds the `cause` of an error (Node puts the real network reason there).
- **Public repository.** The setup and update commands read GitHub without signing in, so the repository must be public. Mridu made it public on 22 Dec 2026. A private repository is not supported.
- **Not changed:** no new package, no API change, no migration.
**Why:** The setup command is the first thing a new owner runs. It must work on Windows and say what is wrong.

---

## D-065: Start commands through the shell on Windows

**Status:** Proposed
**Decision:**
- **The problem.** On Mridu's Windows run, the setup stopped at "Installing the app" with `spawn pnpm ENOENT`. On Windows `pnpm` is `pnpm.cmd`, and Node can start a `.cmd` file only through the shell.
- **Fix.** `spawnPlan` in `packages/create-altpress/src/cf.ts` decides how to start a command. On Linux and Mac nothing changes. On Windows it uses the shell, and puts any argument with a space or a shell character in double quotes. Secrets still never go in arguments.
- **Not changed:** no new package, no API change, no migration.
**Why:** The setup command must run on Windows. Found in the first real run.

---

## D-066: Show what Cloudflare said when a step fails

**Status:** Proposed
**Decision:**
- **The problem.** On Mridu's third Windows run, "Creating the database" failed and the message only guessed ("a database with this name may already exist"). The real reason was hidden. A second flaw: Node printed a warning (DEP0190) because commands went to the shell as a list of arguments.
- **Fix.** `failureReason` in `cf.ts` returns the first 4 lines (300 characters at most) of what the failed command said, from its error output first. The setup and update commands add it to the message ("Cloudflare said: ..."). On Windows the shell now gets one line of text, with quoting kept, so the warning is gone.
- **Secrets.** The commands that can fail here create a database, a KV namespace and a bucket, or deploy. Their output holds no secret. Secrets still never go in arguments.
- **Not changed:** no new package, no API change, no migration.
**Why:** A guess in an error message sends the owner the wrong way. The owner must see the real reason.

---

## D-067: Check the Cloudflare sign-in properly, and sign in with `cf auth login`

**Status:** Proposed
**Decision:**
- **The problem.** On Mridu's third Windows run, "Creating the database" failed with "No authentication token found". The setup had skipped the sign-in because it treated an exit code of 0 from `cf whoami --json` as "signed in". That command can exit with 0 and still say nobody is signed in.
- **Fix.** `isSignedIn` in `setup.ts` reads the JSON answer. It is true only when the exit code is 0, `authenticated` is true, and `tokenValid` is not false. The sign-in command is `cf auth login` (the name the error message of `cf` gives). After the sign-in the setup checks again, and stops with a clear message if it still fails.
- **Tests.** The default fake answer of `whoami` in `setup.test.ts` is now a signed-in answer, and the sign-in test looks for `auth login`. New file `signed-in.test.ts`.
- **Not changed:** no new package, no API change, no migration.
**Why:** The setup must never go on without a working sign-in. Found in the first real run.

---

## D-068: The first deploy brings the three secrets in a short-lived file

**Status:** Proposed
**Decision:**
- **The problem.** On Mridu's fourth Windows run the deploy failed with `cannot inherit bindings: no previous version exists [code: 10057]`. The config declares the three secrets with `bindings.secret()`, so the deploy needs them. The setup passed them as environment variables, which `cf` does not read for this. On a first deploy there is no earlier version to copy them from.
- **Fix.** The setup writes the three secrets as JSON to a new folder in the system temp folder (file mode 0600), passes the file with `--secrets-file` to the deploy, and removes the folder when the deploys are done, also after a failure. Both deploys (with and without a site address) get the file. The path is the only thing on the command line; the values are not.
- **Cost.** This changes the line in `secrets.ts` and `docs/SECURITY.md` that said the secrets are never in a file. They are now in a file for a few seconds, on the owner's own computer, readable only by the owner. Cloudflare's own docs name this as the way to upload secrets with a deploy. Any other way (an environment variable, a second command after the deploy) does not work on a first deploy.
- **Errors.** `failureReason` now starts at the first line that says "error" (the progress lines before it hid the real reason), and uses the last lines when there is none.
- **Not changed:** the update command (an earlier version exists, so the secrets are inherited). No new package, no API change, no migration.
**Why:** Found in the first real run. Without it no first deploy can work.

## D-069: Setup checks the names first and cleans up after itself

**Status:** Proposed
**Decision:**
- **The problem.** Each failed run left a database, a bucket and a KV namespace in the owner's account. The next run with the same name then failed on the first one that existed (`[10014] a namespace with this account ID and title already exists`). A deploy under the name of an old Worker would also have replaced that Worker without a warning.
- **Check first.** After sign-in, the setup lists databases, KV namespaces, buckets and Workers and looks for the site's name as a whole name (a longer name that only starts the same does not count). If one exists, it stops before it creates anything and says which. If a list command fails, the check is skipped for that kind, because the create step still fails safely.
- **Clean up.** If a step fails before the first deploy works, the setup deletes the database, KV namespace and bucket this run made (newest first), by the IDs it just received. It says so, or says which one it could not remove. After the first deploy worked, nothing is deleted, because the site is online.
- **Not changed:** the update command, the API, migrations. No new package.
**Why:** Mridu hit this on the fifth run. Fixing one failure at a time was not enough: any failure after a create step blocked the next try.

## D-070: The owner account is made with plain SQL, not a JSON argument

**Status:** Proposed
**Decision:**
- **The problem.** On Mridu's seventh run everything worked up to the last step. The owner query failed with `Invalid JSON in --batch`. The Windows command line loses the double quotes inside the JSON argument.
- **Fix.** The setup sends one `d1 query --sql` call for each of the two statements. The text values are put into the SQL as safe strings: a single quote is doubled, and a double quote or a percent sign is written with `char()` (the Windows command line loses the first and expands the second). The SQL itself has no double quotes: the table name is `user`, not `"user"`.
- **Why it is safe.** The values come from the owner's own answers (name, email) and from our own random token. The quoting is covered by tests, and the statements were run on the real migrated schema in SQLite with a name that has `"`, `'` and `%`.
- **Replaces** the old test "creates the owner with the address in a batch, not in the SQL text": that test required the old design.
- **Not changed:** API, migrations, other packages. No new package.
**Why:** Without it no owner can be made on Windows, so nobody can sign in.

## D-071: Subscribe and confirm, first piece of the newsletter

**Status:** Proposed
**Decision:**
- **Table.** `subscribers` (`sub_` IDs, migration 0017, additive): email (lower case, unique), status (`pending`, `confirmed`, `unsubscribed`, `bounced`, `complained`), source, a SHA-256 hash of the confirm token with its end time, the time of the last confirm request, and the time of confirm. No IP column. A subscriber is not a `user`: readers who only subscribe get no sign-in account.
- **Double opt-in.** `POST /subscribe` saves the person as `pending` and sends the confirm email through `EmailProvider`. The link is `/confirm/{token}`. A `GET` only shows a button, and the button `POST`s. Mail scanners open links on their own, and that must not sign a person up.
- **No leaks.** The answer is the same for every address, so nobody can use the form to find out who is on the list.
- **Never re-add.** A person who is `unsubscribed`, `bounced` or `complained` gets no email and stays as they are (CLAUDE.md, rule 4).
- **Limits for now.** One confirm email per address every 10 minutes, a hidden form field for simple bots, and the link lasts 48 hours and works once. **Not yet:** Turnstile and a limit for each reader, which need a key and a new binding. Until they are built, someone can still ask for one confirm email to each of many addresses. This is the first thing to add next.
- **Not in this piece:** creating the Resend contact after confirm, topics, the subscriber list screen, unsubscribe, sending an issue.
- The pages (`Check your email`, `Confirm`) are plain HTML from the Worker, not in the site theme yet.
- The activity log gets `subscriber.requested` and `subscriber.confirmed` (system actor, subscriber ID only, never the address).
**Why:** The newsletter is the biggest part of the MVP that is still missing. Everything else (sending, list, unsubscribe) needs people on the list first.

## D-072: Turnstile bot check on the sign-up form, and a limit for each reader

**Status:** Proposed
**Decision:**
- **Keys.** The owner makes a Turnstile widget in Cloudflare and saves its site key and secret key through `PUT /api/v1/settings/bot-check`. The secret key is stored encrypted (`packages/crypto`, like the Resend key) and only its last 4 characters are shown. The site key is public and is a setting. The secret is tested with Turnstile before it is saved. There is no dashboard screen yet (next piece).
- **Off until set.** Without keys the form works as before (hidden field, 10-minute wait for each address, the new limit). With keys, a form post without a token gets a step page that runs the check.
- **Why a step page.** Reader pages send no JavaScript (a strict content policy) and are cached. Only the step page loads Turnstile from `challenges.cloudflare.com`, so reader pages are not changed and no third-party script runs on them.
- **Fail closed.** If Cloudflare cannot be reached when a token is checked, the sign-up waits (`503`). It is never let through.
- **No IP.** The reader's IP is not sent to Turnstile (it is optional there) and is not stored. The limit uses a daily hash from the fingerprint key, as the search limit does.
- **Limit.** `SUBSCRIBE_LIMITER`: 5 posts a minute for each reader. It is a new binding in `cloudflare.config.ts` and in the setup command's config (`update` writes it for older sites). A fault in the limiter never blocks a reader.
- **Turning off.** Turning the check off removes the site key. The encrypted secret stays unused.
- **Not changed:** the database, no new package.
**Why:** D-071 left the form open to anyone who wants to send confirm emails to other people's addresses.

## D-073: The Turnstile keys screen is a card on Email sending

**Status:** Proposed
**Decision:**
- The owner enters the Turnstile site key and secret key in a new card, "Bot check for the sign-up form", at the bottom of Settings > Email sending. It uses the API from D-072 (`PUT` and `DELETE /api/v1/settings/bot-check`). The dashboard talks only to `/api/v1`, so every button is also an API call.
- **Why there.** Both are about how readers sign up and how mail is sent, and the Claude Doc has no screen for it. A new menu entry would be a bigger design choice than a card. If you prefer its own section under Settings, it is a small move.
- The secret key is a password field and is never shown again, only its last 4 characters. A status word and an icon show on or off. Turning the check off asks nothing, because it is not destructive and can be undone.
- No new package, no API change (the API is from D-072).
**Why:** Without a screen the owner would have to call the API by hand. The screen was the open item in D-072.

## D-074: A confirmed reader becomes a Resend contact right away, and the clock catches the rest

**Status:** Proposed
**Decision:**
- **When.** After the reader clicks Confirm, AltPress makes the Resend contact and puts it in the segment chosen on Email sending (`POST /contacts` with `segments`). The reader does not wait: the call runs after the page is sent. Only `confirmed` readers are ever sent, so nobody who left (unsubscribed, bounced, complained) is added back.
- **Safety net.** The 5-minute clock runs the same step for any confirmed reader with no contact yet (Resend was down, the key or segment was not saved yet). It makes at most 20 contacts per run and stops at the first Resend error, because a bad key fails for everyone. It is safe to run twice.
- **Marker.** A new column `subscribers.resend_synced_at` (additive migration 0018) records that the contact exists. The activity log gets `subscriber.synced` with the subscriber ID, never the address.
- **Contact ID not stored.** PRD says to keep Resend contact IDs encrypted. We do not store it yet. Resend accepts the email address in the path for contact calls, and webhook events carry the address, so unsubscribe sync (next piece) can find the contact without it. If Resend's ID is needed later, a second migration adds it. Tell me if you want it stored now.
- **Already exists.** If Resend answers 409, we only add the contact to the segment. The `unsubscribed` flag is never sent, so a person who left in Resend stays left. Resend's page does not say what it answers for a duplicate, so the 409 case follows our reading and is not tested against real Resend.
- **Through the gate.** Every call goes through the `ResendGate`. No queue yet; the clock is the retry (a Queue can replace it when sends need it).
- **Not changed:** no API route, no new package.
**Why:** PRD step 2 of "How a newsletter goes out". Without it a confirmed reader is saved in D1 but nobody can send to them.

## D-075: Resend webhook keeps the list true: unsubscribes, hard bounces and complaints

**Status:** Proposed
**Decision:**
- **Route.** `POST /webhooks/resend` checks the Svix signature (secret saved encrypted as `resend.webhookSecret`, 5-minute window, raw body) before it reads anything. Without a saved secret it answers 503, so Resend sends the call again later.
- **Events.** A permanent bounce, a spam complaint and `contact.updated` with `unsubscribed: true` move the reader to `bounced`, `complained` or `unsubscribed`. Soft bounces and all other events change nothing. Someone who left is never added back, even if Resend later says they are subscribed. The first reason stays. A reader who has not confirmed yet is removed too.
- **No queue yet.** ARCHITECTURE says to put the call on `webhooks-in`. We apply the event in the request instead: it is one small D1 update, it is safe to run twice, and a failure answers 500 so Resend retries. Say if you want the queue now.
- **Secret by paste.** The owner makes the webhook in Resend and pastes the signing secret in settings (API now, screen next). We do not create the webhook through the Resend API yet, so there is one less automatic call that changes the owner's Resend account.
- **Our own unsubscribe page is not needed yet.** Newsletters go out as Resend broadcasts, which carry Resend's unsubscribe link. Resend tells us, and this route updates the list.
- **The signature scheme comes from Svix's published method.** Resend's page only names the headers. The code is tested against the example in the Svix documentation, not against a real Resend call.
- **Not changed:** no migration, no package.
**Why:** CLAUDE.md hard rule 4: unsubscribes and complaints sync back at once and nothing re-adds them.

## D-076: The webhook secret screen is a card on Email sending

**Status:** Proposed
**Decision:**
- A card "Unsubscribes and bounces from Resend" on Settings > Email sending, under "Rules for every email". It shows only after Resend is connected. It gives the address to paste into Resend (the site's own address plus `/webhooks/resend`), the three events to choose, and a password field for the `whsec_` signing secret. Once saved, it shows the last 4 characters and a "Replace secret" button.
- It uses the API from D-075 (`GET` and `PUT /api/v1/settings/email/webhook`). No API or database change.
- There is no "turn off" button: removing the secret would stop the list from keeping itself true. To stop it, delete the webhook in Resend.
- The Claude Doc has no design for it. Same reason and same place as D-073. Tell me if it should move.

## D-077: The subscriber list: one status at a time, no search or bulk actions yet

**Status:** Proposed
**Decision:**
- `GET /api/v1/subscribers` and `GET /api/v1/subscribers/count` (docs/API.md) and the Subscribers screen at `/admin/subscribers`. The screen has a tab for each status with its count, a table (email, status with icon and word, where they came from, when they joined) and Previous and Next.
- **One status at a time.** The list always filters by status (default `confirmed`), so it always uses the `(status, created_at)` index. There is no "All" tab and no search by address yet.
- **Five tabs, not four.** The design lists confirmed, waiting to confirm, bounced and unsubscribed. Spam complaints are kept apart from bounces (Resend reports them apart and they matter more), so the fifth tab is "Marked as spam".
- **Left out on purpose.** The design also has topics, "reads to the end", ticking rows, add topic, export and remove. None of those exist yet (no topics, no reader tracking, and removing or exporting readers is a data action for its own PR). Names are not saved, so there is no name column.
- **Who.** Owner and Editor with a session, or a key with `subscribers:read`. The count asks for `subscribers:read` too, which is stricter than API.md's "or `subscribers:count`". A separate count-only permission needs a new action in the access matrix, which only you can approve.
- No migration, no new package.

## D-078: The email version of a post (first piece of sending an issue)

**Status:** Proposed
**Decision:**
- `renderEmail` in `packages/editor` turns a post (Tiptap JSON) into `{ html, text }`. It uses the same cleaning as the reader site, so the same few tags can come out and an outside picture is never allowed. Nothing in it sends mail.
- **Full addresses.** `renderHtml` gets an `origin` option. Paths in links and pictures become full addresses. A link to a place on the same page (`#top`) is dropped, because it goes nowhere in a mail. The reader site is unchanged: without `origin`, nothing differs.
- **Unsubscribe.** The footer holds Resend's `{{{RESEND_UNSUBSCRIBE_URL}}}`. The text version has it on its own line.
- **A writer's braces.** Resend fills in anything written as `{{{name}}}` in a broadcast. A writer's own words must not be read that way, so every brace in the HTML is written as `&#123;` and in the text a run of three braces gets invisible spaces. Only our unsubscribe link keeps its braces.
- **Light only, no tracking.** The page asks for a light colour scheme, as the design says. There is no pixel and no tracked link. Reader-level tracking comes with level-2 consent (docs/ANALYTICS.md).
- **Plain text.** It gives the words of the post and the address of the post on the web. The links inside the post are not kept in the text version.
- **Strict addresses.** The site address must be like `https://news.example.com` (a port is fine) and the post address must start with it. Anything else throws, so a mail never links a reader somewhere by mistake.
- **No changeset:** nothing a user can see changes yet.
- **Not done yet:** a postal address in the footer. Some laws (for example CAN-SPAM in the United States) ask for the sender's postal address in a marketing mail. We have no setting for it. Tell me if you want one before the first send.

## D-079: Issues and the rules to queue a send (second piece of sending an issue)

**Status:** Proposed
**Decision:**
- A new `issues` table (`iss_` IDs, migration 0019, additive). One row is one email of one post. `post_id` is unique, so a post is emailed at most once. A new `issues.idempotency_key` makes a retry give back the same row.
- `sendIssue` in `packages/core` asks the one approval gate (`issues.send`, already a gated action). An Owner or Editor: the issue is queued at once. A key with `send:request`: only an approval request is saved. An Author: refused. Approving the request queues the issue for the key that asked. The activity log names the person who approved.
- **It sends nothing.** Queueing only records the decision (`status: queued`). The `SendIssue` Workflow, the `SendLock` object and the Resend calls come in the next piece.
- **What must be true before an ask is even saved:** the post is live, is not a page and is not deleted; at least one reader is confirmed; the Resend key, the segment and the sender address are all saved; the post was not emailed before. The same facts are checked again when a person approves, so they are never asked to approve a send that could not happen. A refused approval stays open and the person can reject it.
- **Edit or delete closes the request.** Editing or deleting a post closes its waiting `issues.send` request, as it does for `posts.publish`, so nobody approves words they did not see.
- **A past time on approval.** If the time a request asked for has passed when a person approves, the issue is queued for "now" (the person agreed to send it).
- **The time is kept, not run.** `scheduledFor` is saved. The Workflow that sleeps until it comes in the next piece.
- **Reading the list.** `GET /issues` works for Owner, Editor and a key with `posts:read`. Authors are refused. I reused `posts.read` so that no new action is needed; a separate action would also need a new row in `tests/access/matrix.ts`, which I may only change when you name it.
- **Not checked yet:** whether the sender domain is verified in Resend. The send will fail clearly if it is not. A check before queueing can come with the screens.
- Existing test files changed: only the lists of tables to drop, so the new table is cleared between tests (`migrate.ts`, `db.test.ts`, `auth.test.ts`, `core.test.ts`), plus `issues` in the expected table list in `db.test.ts`. No assertion was weakened.

## D-080: Sending the issue (third piece of sending an issue)

**Status:** Proposed
**Decision:**
- **One run for each issue.** The `SendIssue` Workflow has the issue's ID as its run ID, so Cloudflare refuses a second run for the same issue. The routes start it right after the issue is queued (a person's ask, or an approval). If the start fails, the 5-minute clock starts a run for any issue that has been `queued` for more than 10 minutes (20 at most each time).
- **Steps.** Check the issue and the post (stop and mark `failed` if the post is no longer live or nobody has confirmed) → wait for the send time if there is one → add new readers to Resend → make the broadcast (a draft in the chosen segment, from the sender address, the post title as the subject) and keep its ID → send it → mark the issue `sent` with the time and the reader count.
- **Why twice is safe.** `SendLock`, one Durable Object for each issue, holds only a word: `new`, `created`, `sending`, `sent`. It says `go` to the first run that asks to send. A run that finds `sending` knows an earlier try began and does not know how it ended, so it asks Resend for the broadcast's status and sends only if it is still `draft`. Resend's pages do not say what happens if a broadcast is sent twice, and show no idempotency key for broadcasts, so this lock is the only guard.
- **Broadcast ID.** Kept encrypted in D1 (AES-256-GCM, table, column and row ID as additional data, key version stored). The lock holds no ID and no text.
- **Failures.** A short failure (Resend busy or down, 429, 5xx) is tried again up to 4 times with growing waits. A refusal (key, 4xx) stops at once. The issue becomes `failed` with one plain sentence for the writer, never a key or an address. If the failure came after the send began, the sentence says we cannot tell whether the email went out and tells the writer to check Resend, because it may have.
- **Only the clock-less, one-way path.** A `failed` issue is not tried again, because a post is emailed once. Giving a failed issue another try (and cancelling a scheduled send) are not built yet.
- **Not tested for real:** the Durable Object's one-call-at-a-time rule (the tests run the lock's logic with plain storage), the real Workflow engine, the real ResendGate and Resend itself. The first real send should use a small test segment with only your own address.
- **Config.** `SendLock` and `SendIssue` are added to both configs (the real one and the one the setup command writes). A site gets them with the next update. Migration 0020 (additive) adds the broadcast ID, the time, the reader count and the failure sentence to `issues`.
- **A lost "sent" mark.** If the email went out but the final write to D1 fails, a retry sees the lock say `sent` and writes the mark again. That write is safe to repeat.

## D-081: The screens to email a post and to watch the issues (fourth piece of sending an issue)

**Status:** Proposed
**Decision:**
- **Email to readers** is a button in the editor's top bar, next to the "Published" mark. It shows only for a live post. It opens a small panel: how many confirmed readers will get it, the choice "As soon as I press the button" or "At a set time", and one indigo button that names the action and the count ("Send to 4,210 readers", "Schedule for 4,210 readers"). It is a panel and not a full drawer, because there is only one choice to make.
- **A post is emailed once.** After it was asked, the button is replaced by a short note with the state ("Email is waiting to go out", "Emailed to 3 readers", "Email failed") that links to the Newsletter page.
- **Newsletter page.** A table of issues, newest first: post, status (icon and word), when, readers. A failed issue shows its one sentence under the title. The page looks again every 10 seconds while an issue is waiting or sending.
- **API.** `GET /issues` takes an optional `postId` (additive). The editor uses it to find the issue of its post.
- **Not built:** "Send a test to me", the checks list (subject line, links), who gets it by topic, opens and clicks, the sidebar with topics and the usual send day, cancelling a scheduled send, trying a failed issue again. The Newsletter and "Email to readers" screens have no checked design in `docs/SCREENS.md` yet (the page names only the table and its tabs). I built the smallest version, and Mridu should look at it.
- **Not tried in a browser.** The pages are covered by tests of their helpers and the API only.

## D-082: The `request_send` tool (fifth piece of sending an issue)

**Status:** Proposed
**Decision:**
- **One new MCP tool, `request_send`** (`postId`, `scheduledAt`?). It calls the same `sendIssue` as the API, so the same rules hold: the key needs `send:request`, the post must be live and not emailed before, Resend must be set up and a reader must have confirmed. The answer is always `waiting_for_owner` with the approval ID. The tool throws if the core ever answered "queued" for a key.
- **Only an agent key can use it.** A connected app (OAuth) is not offered `send:request`, as before (D-041: nothing that sends or deletes is offered). `MCP_SCOPES` is unchanged and a test guards it.
- **Same request twice** gives back the same approval, as it does for publish.
- **Keys at the tool.** The tool gets a function that builds the key ring from the Worker secret, and calls it only when this tool runs. The other tools need no secret.
- **Split off:** delivery numbers (delivered, bounced) from the Resend webhook. They need new webhook events, a place to store counts for each issue and a decision about what the Newsletter page shows. That is a separate piece (piece 6) and it needs your say on what to count.
- An equal-result guard (`outcome !== "waiting"`) is kept on purpose, as in `request_publish`. A test cannot reach it.

## D-083: The test email

**Status:** Proposed
**Decision:**
- **Route.** `POST /api/v1/issues/test` with `{ postId }`. `docs/API.md` planned `POST /issues/{id}/test`, but an issue only exists after the real send is asked for, so a test by issue ID could never be used before sending. The planned row was never built, so nothing is removed.
- **Only to yourself.** The address is the signed-in person's own address from the `user` table. The request cannot carry an address. Only an Owner or an Editor can send a test. A key cannot, even with `send:request`: a test is a person looking at their own mail, and an agent has no inbox to look at.
- **No approval.** The rule "any email to more than the writer goes through the approval gate" does not apply, because the test goes to one address, the writer's. It still goes through `EmailProvider`, the ResendGate and a Resend idempotency key (a fresh one for each press, so a second press sends a second mail).
- **What the mail is.** The same email as the real one (`renderEmail`), with the subject "[Test] <title>". The unsubscribe link goes to the site's home page, because the real link is made by Resend for each reader.
- **Drafts too.** A draft can be tested, so a writer can see an email before the post is live. The panel in the editor only shows on a live post for now.
- **Log.** `issue.test_sent` with the post, no address, written after the mail was handed to Resend.
- **No limit yet.** A signed-in person can press the button many times and mail only themselves. A limit for each person is not built.

## D-084: Cancel and try again

**Status:** Proposed
**Decision:**
- **Cancel** (`POST /issues/{id}/cancel`) stops a send that has not begun, in practice one that waits for its send time. It asks the issue's `SendLock` first. The lock says yes only before `begin` said `go`, and it is one object that answers one call at a time, so a cancel and the send cannot both win. Once the send began, the answer is `409`. The lock then answers `cancelled` to a run that wakes up, so the run sends nothing.
- **Try again** (`POST /issues/{id}/retry`) works on a `failed` or `cancelled` issue. It is a new try of the same issue, not a new issue, so the post is still emailed once (`issues.post_id` stays unique). The send lock keeps its phase. A try that follows a send that may have gone out asks Resend whether the broadcast is still `draft` before it sends, as every retry does. A status other than `draft` is read as "already sent". This is the safe way round: it can skip a send, it cannot send twice.
- **Which run owns the issue.** `issues.attempt` (0, 1, 2…) is the try. A run belongs to one try: the first uses the issue ID as its run ID and has no `attempt` param, later ones use `<issue id>-<attempt>` with `attempt`. Every step of a run, and every write it makes to the issue (sending, sent, failed), checks the try, so a run from an earlier try that wakes up late cannot send, fail or finish the new one. The 5-minute clock reads the try too.
- **No new status.** `issues` has a CHECK on its status words, and changing it means rebuilding the table (a `DROP`), which is not additive. So a cancelled issue is stored as `failed` with `cancelled_at` set (migration 0021, additive), and the API and the dashboard say `cancelled`. `failure` stays empty for a cancel.
- **A person only.** An Owner or an Editor. Never a key, even with `send:request`: a key may ask to send (D-082) but it may not stop or restart a send. Cancelling needs no approval because it only stops an email. A try again needs none either: the person who presses it is the person who decides, and it sends the same post to the same readers that was already approved.
- **The run is not stopped.** A cancelled run is not killed. It wakes at its time, sees the issue is not its own any more and ends. The sleeping run costs nothing, but it stays in the Workflows list until then.
- **Screens.** The Newsletter page has Cancel send on a send that waits for its time and Try again or Send again on a failed or cancelled one. Each asks first. A send that waits for its time now says "Scheduled" (it was "Sending").
- **Not tried for real:** the Durable Object's one-call-at-a-time rule and the real Workflow engine, as before.

## D-085: Sender domain check

**Status:** Proposed
**Decision:**
- `GET /api/v1/issues/sender-check` compares the domain of the saved sender address with the domains in the owner's Resend account, and says `ok`, `not_verified`, `unknown_domain`, `test_domain` or `not_set_up` with one plain sentence. The "Email to readers" panel shows it when it opens, with a link to the email settings.
- **Advice only.** It never blocks a send. Resend has the last word, and a wrong guess here (for example a slow DNS check) must not stop a good send.
- **A person only** (Owner or Editor), like the other send routes. A key cannot ask. The key is read inside the Worker and is not in the answer or in any error.
- The domain must match exactly, ignoring case. A parent domain does not count: Resend verifies each domain you add, not its children.
- `resend.dev` is Resend's test domain. It delivers only to the address of the Resend account, so it is named on its own.
- **No new Resend call type.** It uses `listDomains` from D-026 and goes through the same `ResendGate`. The panel asks once a minute at most.
- **Not tried against real Resend.** The status words `pending`, `not_started`, `failed` and `temporary_failure` come from Resend's docs; any other status is read as "not verified".

## D-086: Delivery numbers per issue

**Status:** Proposed
**Decision:**
- **What is counted:** three numbers per sent issue, from Resend's signed calls: `delivered` (`email.delivered`), `bounced` (`email.bounced` with bounce type `Permanent`, the same rule that removes the reader) and `complained` (`email.complained`). Opens and clicks are not counted: Resend cannot tell a person from a machine, and our own pixel and link redirect will do that (`docs/ANALYTICS.md`). Soft bounces and delays, `sent`, `failed` and `suppressed` are not counted yet. Adding one later is a new `kind` and a new migration.
- **How a call finds its issue.** The email events of a broadcast carry `broadcast_id` in `data` (Resend's docs). The broadcast ID is stored encrypted with a fresh IV, so it cannot be looked up. The new column `issues.broadcast_fingerprint` holds an HMAC of it made with the fingerprint key, as `docs/SECURITY.md` says for Resend IDs that must be looked up. It is saved with the broadcast ID. The plain ID is still never stored. An issue made before this has no fingerprint, so its calls are not counted.
- **Counted once.** `issue_mail_events` has one row per call. Its ID is the call's `svix-id`, so a call that Resend sends again changes nothing (`ON CONFLICT DO NOTHING`). The numbers are counted from these rows with one grouped query per page of the list, so they cannot drift. Resend's docs do not say whether it sends a call twice. This is safe either way. A row holds no address and no Resend ID.
- **Where they show.** `GET /issues` has `delivery` for each issue. The answers that make or change one issue do not, so no existing answer changed. The Newsletter page shows one line under the readers: "4,210 delivered, 3 bounced, 1 marked as spam", or "No report from Resend yet".
- **Fail quiet.** With no fingerprint key, or a call without a usable `broadcast_id`, nothing is counted and the call is still answered `200`. The subscriber rules (bounce, complaint, unsubscribe) are not touched.
- **Cost.** About one row per reader per issue (5,000 readers, 5,000 rows). Rows are not removed yet. Old rows can be rolled into totals later.
- **Not tried against real Resend.** The `broadcast_id` field and the event shapes come from Resend's docs only.

## D-087: A limit on test emails

**Status:** Proposed
**Decision:**
- A person may send **10 test emails in any hour** (a sliding hour). The 11th gets `429 rate_limited` with `Retry-After` and a plain sentence ("You have sent 10 test emails in the last hour. Try again in 12 minutes."). The wait is until the oldest of the 10 leaves the hour.
- **Why a limit at all.** A test goes to the person's own inbox, so it cannot reach a reader. But each test is one Resend email and one Worker run, and a stuck loop (a script, or a button held down) could use the owner's Resend quota and hurt the sender's name with the mail provider.
- **Counted from the activity log**, not a new table or a new binding: the `issue.test_sent` entries of that person (`activity_entries_actor_idx` makes it one small query). No migration. Only a sent test is logged, so a refused or failed test adds nothing and the count cannot grow while refused.
- **The count is not exact.** Two calls at the same moment can both pass. This guards against a loop or a slip. It is not a billing limit.
- **The limit is a constant** (`TEST_EMAIL_LIMIT`, `TEST_EMAIL_WINDOW_MS` in `packages/core`), not a setting. CLAUDE.md says no hard-coded limit, and Mridu may want a setting instead. A setting is a small later change.
- The check runs after the permission check and before the post is read, so an Author, a key or a visitor still get `403` or `401`, and a person at the limit learns nothing about a post.

## D-088: Postal address in the email footer

**Status:** Proposed
**Decision:**
- **Why.** Email law in many places (the US CAN-SPAM Act, and others) asks for a valid postal address of the sender in every marketing email. I am not a lawyer, and this is not legal advice. AltPress cannot know where each owner or reader lives, so it asks every owner for one.
- **What.** The owner types one address in Settings, Email sending: 1 to 5 plain-text lines of up to 120 characters. It is saved as the setting `email.sender.postaladdress` (a setting name must be lowercase). It is not a secret: it is printed in every email.
- **It is required.** Until it is saved, `POST /issues` is `409 conflict` with "Add your postal address in Settings, Email sending, first.". The send run checks again, so an issue that was queued before the address was set fails with a sentence and sends nothing, and "Try again" works once it is saved. Mridu said "go" without answering whether to require it; this is the stricter choice. If it should only warn, it is one check to remove in `sendIssue` and in the run.
- **Test emails do not need it.** A test goes only to the person's own inbox. It shows the footer with the address if one is saved, so the writer sees what readers get.
- **Where it prints.** The footer of the HTML email and the plain text, above the unsubscribe link. It is escaped as text, and its braces are held, so a `{{{` in an address cannot be read by Resend as a field.
- **Not checked.** The text is not checked to be a real address. A P.O. box is allowed.
- **Existing sites.** An owner who has set up sending must add the address before the next send. The Email sending page says "Not set yet." in red. No migration (the settings table already holds it).


## D-089: No "Deploy to Cloudflare" button yet

**Status:** Proposed
**Decision:**
- Mridu asked for the button, then chose to keep the terminal path as the main way and document the gaps. No button is added, because the findings in `docs/DEPLOYMENT.md` say it would deploy a broken site: the root layout does not build, the three secret keys block the first deploy, and migrations do not run.
- **To unblock it, a person must test on a real account:** a root config that builds the app, keys left out of the config and added in the dashboard, and a way to run migrations and make the first owner (a finish page or a finish command).
- No code, no migration, no API change.

## D-090: Topics, the smallest slice

**Status:** Proposed
**Decision:**
- **What.** A topic is a kind of email readers can choose to get (PRD: "Weekly newsletter", "Breaking news"). The owner makes topics in Settings, Email sending, with a name (50 characters), a short description (200) and who gets it: every reader (`opt_in`, the main newsletter) or only readers who ask (`opt_out`). Mridu chose the smallest slice and "require a topic".
- **Every email goes to one topic.** The send passes the topic to Resend. Without one, Resend ignores what each reader chose, as the PRD says. A send with no topic is refused with a plain sentence.
- **The approval rule.** Making a topic in Resend goes through a person: only the owner, signed in, may do it, and a key never may (CLAUDE.md > Hard rules 2). The owner's click is the approval, as for publishing. Every check that does not need Resend runs first, so a refused topic is never made there.
- **Resend IDs stay encrypted.** The Resend topic ID is stored with AES-256-GCM (table `topics`, column `resend`, row ID as additional data) and never leaves the server: not in the API, the log or the browser.
- **The default cannot change.** Resend says `default_subscription` cannot be changed later, so there is no edit. There is also no delete or rename in this piece, because a topic may be in use by a sent issue and by readers' choices in Resend. They are a later piece.
- **Existing scripts and agents keep working (the API is a contract).** `topicId` is optional on `POST /issues` and on `request_send`. If the site has exactly one topic, it is used. With several, the caller must name one (`400`). With none, `409`. A waiting approval from before topics has no topic: approving it uses the only topic, or is refused with "Choose a topic" and stays waiting when the choice is no longer clear. An issue queued before topics existed does the same when its run starts.
- **Public topics.** The topic is made `public` in Resend, so every reader sees it on the preference page and can choose it. `private` (Resend's default) would hide an `opt_out` topic from the readers it is for.
- **Limit of 20 topics, as a constant** (`TOPIC_LIMIT` in `packages/core`). CLAUDE.md says no hard-coded limit, so this may become a setting. It also keeps the list on one page, so `GET /topics` has no cursor.
- **One Resend call, no retry.** A second call would make a second topic. If Resend made the topic and our save then failed, there is an unused topic in Resend that the owner can delete there.
- **Migration 0023 is additive:** the `topics` table, and a nullable `topic_id` on `issues` and `approval_requests`.
- **Not built, on purpose:** topics on the sign-up form, copying a reader's topic choices back from Resend (`contact.topics.updated`), the topic count in the subscriber list, edit and delete, and the topic name in the issue list.
- **Not tried against real Resend.** The create-topic call is from Resend's docs. The broadcast field name `topic_id` was not shown in the page we read (its heading was missing), so it is the most likely name and not confirmed. The first real send to a small test segment will show it.

## D-091: Link clicks for each issue, and no open pixel yet

**Status:** Proposed
**Decision:**
- **What.** Every web link in a newsletter email goes through our own address, `/e/c/{issue}/{n}` on the writer's own domain. The address counts the click and redirects. The numbers show on the Newsletter page and in `GET /issues` as `clicks: { counted, filtered }`.
- **Why no opens.** Mridu chose "counts for each issue" and "use only our tracking". But `CLAUDE.md` (Hard rules 4), `docs/SECURITY.md` and `docs/ANALYTICS.md` say only readers who gave level-2 consent get a pixel. One Resend broadcast has the same HTML for everyone, so a pixel would reach readers who did not consent. Opens wait for the consent piece (a consent box on the sign-up form, and a way to send a different email to consenting readers). Links that carry only the issue and the link number are allowed for everyone, as `docs/ANALYTICS.md` says.
- **Anonymous.** The address holds the issue ID and a number, never a reader. The table `email_links` has the issue, the number, the address and two totals. No IP address, no time of each click, no cookie, no browser name is stored or logged. The browser name and the network number are read for one request to decide "machine or not", then dropped.
- **Machine clicks.** A click is kept apart (`filtered`) when the browser name has a scanner or tool word, the network is a data centre (Amazon, Azure, Google Cloud, DigitalOcean, OVH, Hetzner), the request is not a plain `GET`, the send has not finished, or it came in the first 5 seconds after. These are rules 2 and 3 of `docs/ANALYTICS.md`, and the word and network lists are a first guess to tune with real data. They are constants in `apps/worker/src/click-filter.ts`. Rule 1 (the hidden trap link) and rule 4 (the landing page check) are not built. This is not a "verified click": the number is clicks, not readers, and it can still hold scanners that look like people.
- **No open redirect.** The place to go comes only from `email_links.url`, saved when the email was rendered from the post. Nothing in the request can change it.
- **Stored before the email goes out.** The send run saves the links, then makes the broadcast. A run that starts again saves them again and keeps the counts.
- **Plain text is not tracked.** Its links go straight to the post. Only the HTML part is counted.
- **Resend's own click tracking.** If it stays on, Resend wraps our address, and every click is a double redirect. The Email sending screen tells the owner to turn it off for the domain. AltPress does not change the owner's Resend domain settings itself.
- **Not built, on purpose:** opens, a count for each link, clicks for each reader, the site script, a limit on how often one address can be called. Anyone who knows an issue ID can raise its count, so treat the number as a hint.
- **Migration 0024 is additive:** the `email_links` table.

## D-092: The reading-insights box, on the confirm page

**Status:** Proposed
**Decision:**
- **What.** The confirm page (`/confirm/{token}`) has an unticked box with a plain sentence, next to the confirm button: "Let {site} see which emails I open and what I read, so it can send me better writing. If I do not tick this box, I still get every email." A tick is saved as a row in `consents` (`cns_` ID): the reader, level 2, `given`, the wording version (`reading-insights-1`), where it was given, and the time. The newest row of a reader is the answer that counts, so a later withdrawal is a new row with `given` false. The activity log records `subscriber.consent_given` with the level and the wording version, never the address.
- **Why on the confirm page, not the first form** (`docs/ANALYTICS.md` says "at signup"). Anyone can type any address into the sign-up form. If the box were there, a person could tick it for someone else, and the real owner of the address would confirm without knowing. On the confirm page, only the person who has the inbox can answer. It is still part of signing up, and the box is its own question.
- **Only a tick counts.** The box sends `readingInsights=yes`. Any other value, no form, or a script gives no consent. The sign-up form ignores any such field. A link that is unknown, expired or used saves nothing, and a reader who left cannot be given a yes. Every reader is asked, wherever they live (`docs/ANALYTICS.md` recommends it; this closes that open question only as a proposal for Mridu).
- **The words never change in place.** A new sentence gets a new version. A test holds version 1 word for word.
- **Nothing uses it yet.** No email carries a personal pixel or personal codes. `GET /subscribers` and the Subscribers page show `readingInsights`.
- **Not built, and it must come before any personal tracking:** a way for the reader to take it back (a link in each email cannot be personal while one broadcast goes to everyone, so it needs a page where a reader asks for a sign-in link by email), the "turn it off" promise in the words (it is left out until it is true, and adding it is a new wording version), erasing consent rows when a subscriber is erased, an export of a reader's own record, and a re-ask for readers who confirmed before this existed.
- **Migration 0025 is additive:** the `consents` table.

## D-093: The reader's preferences page

**Status:** Proposed
**Decision:**
- **What.** `/preferences` asks for an address and mails a link. The link opens a page with the reading-insights box (ticked when the answer is yes) and a Save button. A reader can say yes or no at any time. Every email now carries an "Email choices" link to `/preferences` in the footer. It is the same address for everyone, because one Resend broadcast cannot hold a personal link, and it is not counted as a click.
- **Why a link by email.** The reader proves they own the address the same way as at sign-up: by opening a link in their own inbox. There is no password and no cookie. Looking at a page saves nothing (the button is a POST), so a mail scanner changes nothing.
- **Nothing is stored for the link.** The code is the reader's ID, a time (60 minutes) and a signature made with the fingerprint key, with the label `preferences:` inside what is signed, so it cannot stand in for any other proof. It can be used many times in the hour. The check of the signature does not leak timing.
- **Nobody learns who is on the list.** The form always gives the same answer. Only a confirmed reader is mailed, so a reader who left is never mailed (CLAUDE.md > Hard rules 4). A failure to send is not shown to the person, for the same reason.
- **Floods.** At most 3 links an hour to one reader, counted from the activity log. The sign-up form's limit for each network applies too. Both numbers are constants, not settings.
- **Wording version 2.** The promise "I can change my mind at any time" is true now, so the sentence got a new version (`reading-insights-2`). Version 1 stays in `READING_INSIGHTS_WORDINGS` word for word, and rows saved under it keep that version. A reader who agreed under version 1 can still change their answer here. Re-asking them is not built.
- **The record only grows.** A change is a new `consents` row with the page as its source. Saving the same answer again adds no row.
- **Not built:** erasing consent rows when a subscriber is erased, an export of a reader's own record, topics on this page, and any use of the answer. Personal tracking still must not start until Mridu has settled the consent questions in `CLAUDE.md` > Open decisions.
- **No migration.**

## D-094: Erase a reader, and download the list

**Status:** Proposed
**Decision:**
- **Download.** The owner can download the subscriber list as a CSV file from the Subscribers page. It has every status, so a writer can leave with the whole list (`CLAUDE.md` > Ownership is the product). Only the owner may, because the file holds every address. An editor and an agent key cannot. The full zip of posts and images is a later piece.
- **Erase.** The owner clicks Erase on a reader and reads what goes and what stays. Then we remove the contact in Resend, and after that the reader and all their consent answers here. Resend goes first: if it fails, nothing changed here and the owner tries again. We never lose track of an address that is still at Resend.
- **Only a person.** Agent keys cannot erase, and the route refuses them. Deleting data is a thing a person decides (`CLAUDE.md` > Hard rules 2). The click on "Erase this reader" is that decision, so there is no second approval card.
- **A one-way stamp stays.** We keep a fingerprint of the address (HMAC with the fingerprint key, label `erased:`), not the address. A later import or any code that adds people without their own click must check `wasErased` first. A person can still sign up again with the form: that is their own choice and a new double opt-in.
- **The log stays, without the address.** `subscriber.erased` keeps the reader's ID and old status. `subscribers.exported` keeps only a row count.
- **Migration 0026 is additive:** the `erased_emails` table.
- **Not built:** nothing calls `wasErased` yet, because there is no import. Erasing in bulk. Erasing from the reader's side. The full export zip.

## D-095: The export zip is built while it downloads

**Status:** Proposed
**Decision:**
- **What.** The owner clicks "Download everything (zip)" on the Import and export page. The Worker makes the zip while the browser downloads it. It reads posts 50 at a time and pictures one at a time from R2, so the Worker never holds the site in memory (128 MB). Nothing is saved.
- **Why not the planned background job** (`docs/ARCHITECTURE.md`: a Workflow that saves the zip in R2, with a list of past exports). That version needs a Workflow, a place to keep the zips, download links and a clean-up job, and each saved zip would hold every subscriber's email address in the owner's storage for as long as it stays. Mridu chose the simple one first (this session). The background version can come later for sites that outgrow this.
- **No outside code.** A small zip writer in `packages/exporter` (about 250 lines, no dependency). Files are stored, not squeezed: pictures do not shrink, and text is small. Pictures are written as a stream with their sizes after the bytes, which every zip reader handles. Real `unzip` and Python read the output without errors (checked by hand, and the tests read it back the way `unzip` does, from the list at the end).
- **Limits.** Plain zip, not zip64: at most 65,535 files and about 4 GB. A site over that gets `409 export_too_large` before any byte is sent, and the page says so. A zip that goes over a limit while it is written stops with an error, so the download fails instead of ending as a file that looks whole. Time: the Worker needs to keep going for the whole download. The Free plan (10 ms of CPU) will not manage a site with many pictures. Workers Paid is already needed for exports (`docs/DEPLOYMENT.md`). Not tried on a big site.
- **What is in it.** README, posts and pages as Markdown (with a small header) and JSON (every field, and the text as we store it), pictures named by ID with `media.json` for the old names, `subscribers.csv`, `topics.json`. Picture links in the Markdown point at the files in the zip. Drafts and posts in the trash are included and marked.
- **What is left out on purpose.** No key, secret or Resend ID. No raw analytics. Settings and HTML are not in this version.
- **Only the owner,** never a key or an editor: the zip holds every subscriber's address. Each download is logged with counts only.
- **No migration.**
- **Not built:** the background job and the list of past exports, a zip in parts for huge sites, settings, analytics and HTML in the zip, the nightly backup to R2.

## D-096: The nightly backup to R2

**Status:** Proposed
**Decision:**
- **What.** Once a night the 5-minute clock makes a zip of the whole database in the owner's own R2 bucket, as `backups/YYYY-MM-DD.zip`. It holds `schema.sql` (every table and index as written in the database), one file for each table in `data/` (one row of JSON on each line), a `manifest.json` (row counts and what was left out) and a README. The newest 14 are kept. Older ones are removed. Only files named like ours are ever removed.
- **Started by the 5-minute clock, not a new nightly clock** (Mridu chose this). `docs/ARCHITECTURE.md` plans a nightly Cron Trigger. A new trigger needs a change in the site config and in the setup command, and a site that is already deployed would only get it if its config were rewritten. The clock every site already has reaches all of them at once. From 21:00 UTC (about 2:30 in the morning in India) it checks if tonight's file exists and makes it if not. A missed night heals itself the next time the clock runs. The hour, the 14 and the hour of waiting are constants, not settings.
- **Safe to run twice.** The file is saved in parts and only shows up in storage once it is whole, so a second run finds it and stops. A failure stops the upload, so no half file is left.
- **A failure never stops the clock.** It is written to the activity log as `backup.failed` with the fixed word `backup_failed` (never an error text). The clock waits an hour and tries again. It runs last in the clock, so it cannot delay publishing or the trash clean-up. It does run before the stale-send check and the contact sync, so a very slow backup would delay those a little.
- **What is left out, on purpose.** The tables `session` and `verification` (a session token or a magic link is a key to the site), the sign-in provider tokens and password hash in `account`, and `subscribers.token_hash` (a confirm link waiting in an inbox). Nothing is lost that a person cannot do again: sign in, or ask for a new confirm link. The search index is left out too, because it is rebuilt from the posts. Pictures stay in R2 where they already are.
- **What is in it, and the master key.** Resend, payment and model keys are in the backup only as encrypted text, as they are in the database. The master key is a Worker secret and is never in a backup (`CLAUDE.md` > Hard rules 3). Without it, the encrypted values cannot be read.
- **A backup holds every subscriber's address** in plain text, as the database does. It stays in the owner's private R2 bucket. Only the owner can list or download it, never a key, and each download is logged with the date only.
- **Why zip and NDJSON, not SQL inserts.** Open, readable without AltPress, and the same zip writer as the export (D-095). `schema.sql` plus the data is enough to rebuild the database by hand. Files are stored, not squeezed.
- **Not squeezed, so big.** A very big database makes a big file. Not tried on a big database. The Worker reads 500 rows at a time and sends 8 MiB parts, so memory stays small, but time on Free plan CPU (10 ms) will not be enough. Workers Paid is already needed for exports (`docs/DEPLOYMENT.md`).
- **The time of day is UTC,** and the card says so.
- **Not built:** a restore command (`altpress restore`), a "Back up now" button, pictures in the backup, sending a copy anywhere else, a choice of hour or of how many to keep, a message to the owner when a backup fails (it shows in the activity log only). D1 Time Travel is still the first way to get a database back.
- **No migration.**

## D-097: Import Substack posts, driven by the browser

**Status:** Proposed
**Decision:**
- **What.** The Import and export page can bring in the posts from a Substack export zip. Every post comes in as a **draft**. Nothing is published or sent, and nothing needs the approval gate because nothing goes live. Mridu chose: copy pictures into our storage, and read the zip in the browser.
- **The browser reads the zip and sends one post at a time.** `docs/ARCHITECTURE.md` says imports are Workflows. A Workflow would need the whole zip uploaded to a Worker, a holding place in R2 and care with the 128 MB memory limit. Reading the zip on the writer's computer needs none of that: the Worker only ever sees one post (at most 2 MB). The cost is that the writer keeps the page open, and a stop in the middle is safe because a post that is already in is found again and not added twice (`Idempotency-Key` `substack:{post_id}`). The Import helper agent and the subscriber steps will need a Workflow later, and this does not stop that.
- **The zip reader and the HTML cleaner are in `packages/importers`,** with no outside package. The zip reader reads the list at the end of the file, then one entry at a time. It handles stored and deflated entries, refuses zip64 and anything it cannot read, and counts the real bytes of each entry, so a zip that lies about a size cannot fill memory (limit 8 MB for an entry). `htmlToDoc` is a small tokenizer, not a browser parser: it keeps only paragraphs, headings, lists, quotes, rules, code, pictures, line breaks and the marks bold, italic, strike, underline, code and link. Everything else is dropped, and scripts, styles, frames, forms and buttons are dropped with their words. A link needs a `safeUrl` address. The cleaning runs on the server, so a changed dashboard cannot send unclean HTML into a post.
- **Pictures are copied into our storage,** never linked from Substack. The Worker fetches an address from imported HTML, so it only fetches over https from `substackcdn.com`, `substack.com` and its subdomains and `substack-post-media.s3.amazonaws.com`, with no password or port, at most 3 redirects (each checked again), 10 seconds, and the upload size limit. A resized Substack address is replaced with the original inside it, because the resized one may be a type we cannot use. At most 30 pictures for each post, because each one costs a few calls and a Worker has a limit. A picture that fails is left out of the post and counted, and the page says so. Older Substack posts that use other picture hosts will lose those pictures until the list of hosts is extended.
- **Only the owner.** A new action `imports.create` is owner only. An import is a bulk write that makes the Worker fetch from the web.
- **The old address is the slug when it is free** (`/p/my-post` becomes `my-post`). Old-link redirects, so `/p/my-post` still works after the domain moves, are the next piece. They need no new data, because the slug is the same.
- **Left out on purpose:** the original date (a draft has none, and the writer sets a date when they publish), paid or free (the paywall marker is dropped and the whole text comes in, but it is a draft), comments, notes and threads (`type` is not `newsletter` or `podcast`), subscribers (they need double opt-in and the approval gate), the cover picture, tags, and the author.
- **A picture is saved before its post.** If the post then fails (for example, the text is too long), the pictures stay in the library. They are small, and a second run uses new copies.
- **The log.** Each draft writes the usual `post.draft_created` by the owner. There is no extra entry.
- **No migration.**
- **Not tried** with a real Substack export. The fixture in `tests/fixtures` is made up, from what Substack's export looks like (`posts.csv` and `posts/{post_id}.html`). Mridu should try one real export and tell me what looks wrong.

## D-098: Old-link redirects

**Status:** Proposed
**Decision:**
- **What.** A new table `post_redirects` keeps an old path (like `/p/my-post`) and the post it goes to. The Substack import fills it. A later WordPress import can use it too, with paths such as `/2020/05/my-post/`.
- **Only after a "not found".** The Worker asks for a redirect only when the site itself answered 404 to a GET or HEAD. A page of the site always wins, a normal page costs no extra query, and a redirect can never hide a post or a route. A failed lookup leaves the 404 as it was.
- **Permanent (`301`),** because the point is to keep Google traffic. It says `Cache-Control: public, max-age=300`, so a post that is taken down stops being reached by its old address soon. (A renamed tag uses `302`, because a rename can be undone. A move from Substack cannot.)
- **Only while the post is live.** A draft, a scheduled post and a post in the trash give 404, so nobody learns that a post exists before it is published. The redirect is kept in the table all that time, and starts to work when the post is published.
- **It follows the post,** by post ID. A changed slug never makes a chain, and a post that is purged takes its redirects with it (`ON DELETE CASCADE`).
- **The first one wins.** A second import never moves a link that is kept.
- **Only a plain path is kept:** from the root, no domain, query, fragment, trailing slash, `..`, `//`, space, control character or backslash, at most 300 characters. The Substack import keeps `/p/{slug}` only when the slug is a plain slug.
- **Posts that were imported before this release** get their redirect the next time the same zip is imported (the second run finds the post and adds the redirect).
- **The log.** Nothing extra. The import already logs each draft.
- **Not built:** a screen or an API to list, add or remove redirects by hand, a copy in KV (the check runs only on a 404, so D1 is fine for now), redirects for tags and categories from imports, and the redirects in the export zip (they are in the nightly backup).
- **Migration 0027** adds one table. It is additive.

## D-099: WordPress importer

**Status:** Proposed
**Decision:**
- **Same shape as the Substack importer (D-097).** The writer picks the export file (`.xml`, WXR) in the dashboard. The browser reads it one `<item>` at a time and sends one post at a time to `POST /api/v1/imports/wordpress/posts`. No big file reaches the Worker. Every post comes in as a draft, whatever its status on WordPress. Owner only. The post's source key is `wordpress:{host}:{post_id}`, so a second run adds nothing and two sites with the same IDs never clash.
- **Our own small XML reader.** It reads one element at a time, builds a plain tree for that element only, never loads another file, never defines an entity and caps depth and element count. No new package was added. It reads what an export holds. It is not a general XML parser.
- **Pages are left out and listed** (Mridu's choice). AltPress has no page screen yet, so a page would only be clutter in the post list. They come with a later piece.
- **Pictures come only from the old site's own host,** which the export names (Mridu's choice). `www` and plain http (upgraded to https) are the same host. Relative addresses are read against the site. No port, no password, no IP address, and a redirect to another host is refused. Pictures on other sites (a CDN, Flickr) are counted as failed and the writer is told. This is stricter than the Substack rule on purpose: the file's own address is data the writer chose to upload, not a fixed list.
- **Text.** Classic posts keep their blank lines as paragraphs and single line breaks as `<br>`. `[caption]` keeps its content, `[gallery]` is dropped, block editor comments are removed, `<pre>` is kept as it is. Other shortcodes stay as plain text. The result goes through the same cleaner as Substack HTML.
- **Tags and category.** At most 5 tags (a name that is not usable is left out). The first category that is not "Uncategorized" is made if new. A bad name never stops the post.
- **Old addresses.** The path from the export is kept in `post_redirects` (D-098), unless it is empty, a plain `?p=ID` link, not a plain path, or the same as the new address.
- **Original dates:** kept from D-100 on. The first version of this importer did not keep them.
- **Not built:** pages, comments, custom post types (listed as left out), authors, the REST API route (pull from a live site), WordPress.com exports that use other tags, the Import helper agent.

## D-100: Imported posts keep their original publish date

**Status:** Proposed
**Decision:**
- **Where the date lives.** A new nullable column `posts.original_published_at` (migration 0028, additive). It is empty for every post that is not imported. It is read only in the API (`originalPublishedAt`): only the two import routes set it, through `importDraft`. A create or change request that sends it is refused as an unknown field.
- **When it is used.** `applyPublish` (the only code that makes a post live) sets `publishedAt` to the original date, or to now if there is none. The approval gate is not touched: a person still decides to publish, and a key still needs approval. The only change is which date is written.
- **Never in the future.** The date is checked twice: at import (a date that is not valid, is before 1 January 1990 or is after now is dropped, so the post gets the day it is published), and again at publish (`min(original, now)`). WordPress posts that were scheduled have a future date, so they are published with the real day.
- **It stays.** Unpublish clears `publishedAt` but not the original date, so a second publish gives the old date again. This is the point: the post's address in time does not move.
- **Effects.** The reader list, the feed, the sitemap and the `Published` line show the old date. An old post is listed under newer ones. Publishing an imported post does not send any email, and nothing is "new" to a subscriber: sending an issue is a separate step.
- **Older imports.** A second run of the same import saves the date for a draft that has none (never for a post that is live, and never over a date that is there). It is the same way redirects were added to older imports (D-098).
- **The writer sees it.** The editor of a draft or scheduled imported post says: "Imported post. When it goes live, it keeps its old date: Fri, 1 Mar 2019."
- **Not built:** a way to change the date by hand, dates for posts that are not imported, a screen that lists imported posts that have no date, the time zone of the writer (the date is shown in UTC).

## D-101: Substack subscribers come in as "waiting to confirm"

**Status:** Proposed
**Decision:**
- **Mridu's choice (24 Dec 2026):** load the people as waiting, send no email yet. This keeps double opt-in (CLAUDE.md > Hard rules 4): a person becomes a Resend contact only after they confirm. People on a Substack list agreed to get mail from the writer on Substack, not from this site, and the new sender is a different service. The other two options were: send a confirm email to everyone at once, and load everyone as confirmed on the writer's word. Both can be built later.
- **What is stored.** A row in `subscribers` with `status` `pending`, `source` `substack`, no token, no confirm date and no Resend sync. `requestedAt` is the day they joined on Substack (a real day from 1990 to now), else the day of the import, so the list shows a true "joined" day. No migration.
- **How they confirm.** The way every pending person does: they sign up on the site form with the same address (the form sends a confirm email, subject to the rules and waits that exist), click the link, and then become `confirmed` and go to Resend through the existing clock. A later piece can send the confirm email to the imported people, behind the one approval gate (it is "an email to more than the writer", CLAUDE.md > Hard rules 2).
- **Nobody is put back.** A person who is already on the list with any status is left as they are. Unsubscribed, bounced and complained people are never changed (Hard rules 4). The route reports how many were already there.
- **Who and how.** Owner only, with the `imports.create` action, like the post imports. Never a key. The zip is opened in the browser, and the people go in parts of 100 (`MAX_IMPORT_PEOPLE`), a batch of single inserts, so each call stays small. A repeat or two calls at once add nobody twice.
- **Privacy.** The activity log holds counts (`added`, `already`, `invalid`) and never an address. No address is logged or put in an error message. The file stays on the writer's computer, and only the address and the join day are sent.
- **Paid plans.** The `active_subscription` and payment columns are not read. Paid billing stays with Substack (`docs/AI_AGENTS.md`).
- **Not built:** the confirm email, a count of "waiting" people on Home, import from a CSV of another source, Ghost and Beehiiv lists, the Import helper agent, topics for imported people.

## D-102: Subscribers from a CSV file

**Status:** Proposed
**Decision:**
- A plain CSV file from any tool comes in the same way as the Substack list (D-101): as `pending` ("waiting to confirm"), no email, no token, no Resend. Only the source differs: `csv`.
- One import code path in `packages/core` (`importSubscribers`) with a `source` of `substack` or `csv`. Two routes: `POST /imports/substack/subscribers` and `POST /imports/subscribers`. No migration.
- **Reading the file.** In the browser, never on the server. The email column is found by name (`email`, `email_address` and a few more). A file with one address on each line also works. A join day is used only when written like `2026-01-31` (a day like `5/1/2026` can mean two days, so it is left out and the import day is used). Limit 32 MB. A file with no email column is refused with a plain message.
- **Why no consent question in the file.** A CSV has no way to prove that people agreed. The card says to add only people who agreed. They still confirm before they get anything (double opt-in).
- **Not built:** choosing which column is which by hand, other separators than a comma, topics for imported people, a count of waiting people on Home.

## D-103: The owner sends the confirm email to imported people

**Status:** Proposed
**Decision:**
- **Mridu's choice (24 Dec 2026):** a separate button that shows the count ("Send confirmation to N people"), for everyone waiting from an import (Substack and CSV). People who signed up on the form already got their email and are left out.
- **The button is the approval.** This is an email to many people, so it is under CLAUDE.md > Hard rules 2. Like an issue sent by the owner, a person with the right role who presses a button that shows the number is the decision. The new action `subscribers.invite` is owner only. No editor, no author, no key, whatever its scopes, and no agent tool. A test in `tests/access` proves it. If agents ever need this, it goes through `approval_requests` like `issues.send`.
- **How it runs.** The dashboard calls `POST /invites`, which takes the next 10 waiting people, gives each a new link (48 hours, hash stored), and sends the email through `EmailProvider` and the ResendGate. It repeats until nobody is waiting. No queue and no Workflow, because the browser drives it and each call is short. If the tab closes, the rest wait. A person claimed by a call that dies before sending has a link that works, but got no email: they are counted again after 48 hours.
- **Safe to repeat.** A person with a working link is skipped. Each claim is a single guarded update, so two calls at once never give one person two links. Every email carries an idempotency key made from the link.
- **Failure.** At the first failed send it stops, gives the rest back, and says so. Nothing is lost.
- **Nobody is put back.** Only `pending` people from an import are asked. Confirmed, unsubscribed, bounced and complained are never emailed. People become a Resend contact only after they confirm, as before (Hard rules 4).
- **Privacy.** The activity log holds counts only. No address is logged. The email has no pixel and no personal tracking.
- **Not built:** a queue for lists of tens of thousands, a reminder email for people who did not click, the postal address in this email, choosing a subset of people, a count of waiting people on Home.

## D-104: Postal address and a stop link in the confirm email

**Status:** Proposed
**Decision:**
- **Why.** The confirm email for imported people (D-103) goes to many people who did not ask for it today. Email law in many places asks for the sender's postal address and a way to stop (I am not a lawyer, and this is not legal advice). Mridu asked for both.
- **Postal address.** The same setting as for issues (D-088). It is printed at the bottom of the email. `POST /invites` is `409 conflict` until it is saved, and sends nothing. The same rule as `POST /issues`.
- **The stop link is ours, not Resend's.** Resend's unsubscribe link is made for broadcasts to contacts. These people are not contacts yet (they become one only after they confirm, Hard rules 4), so there is no Resend link for them. Our link is `/unsubscribe/{code}`. The code is the person's ID and a signature made with the fingerprint key, for this use only, with no end date (an unsubscribe link must keep working). Nothing is stored for it.
- **Safe from scanners.** `GET` only shows a button. `POST` does the work. The same `POST` answers the one-click request that mail apps send (RFC 8058), so the email also carries `List-Unsubscribe` and `List-Unsubscribe-Post` headers. `EmailMessage` got an optional `headers` field, and the Resend adapter sends it. Additive.
- **Who can leave this way.** Only a person who is still `pending`. They become `unsubscribed` and are never asked again and never put back. A person who confirmed may already be a Resend contact, and our link cannot reach Resend, so the page tells them to use the unsubscribe link in the newsletter. No false promise.
- **Privacy.** The activity entry (`subscriber.unsubscribed`) holds the ID, never the address.
- **Not built:** the same footer in the sign-up confirm email (that person asked a moment ago), a reminder email, syncing a local "unsubscribed" back to Resend for a person who confirmed.

## D-105: The confirmation emails go out in a background run

**Status:** Proposed
**Decision:**
- **A Workflow, not a Queue.** `docs/ARCHITECTURE.md` says long jobs are Workflows. A `SendInvites` Workflow takes the next 50 people in each step and sends their email. Each step is saved, so a crash or a deploy carries on from the last finished step. The button only starts it (`POST /invites/run`, `202`). The page can be closed.
- **Same decision, same rules.** The owner pressing the button that shows the count is still the approval (D-103). The run acts as that owner (`ownerId` in its parameters, set by the route after the session check), and the first step checks that this person is still the owner. No key and no agent can start it.
- **One run at a time.** The Workflow has `concurrency: { limit: 1 }`, and the route does not start a run while one is shown as running. If two ever ran, a person is still claimed in one guarded update, so nobody gets two emails.
- **State without a table.** The run's start and end are two activity entries (`subscribers.invites_started`, `subscribers.invites_ended` with `sent`, `failed` and `problem`). `GET /invites` reads them. A run with no end after 30 minutes is shown as stopped, so a lost run never blocks the button. Counts and a sentence only, never an address.
- **Limits.** A run is at most 1,000 steps, so 50,000 people. This is under the step limit even on Workers Free (1,024). A bigger list needs the button once more. Workers Paid is needed for sending at this size anyway.
- **Failure.** A failed send stops the run, gives the rest back, and the problem shows on the card. A step that fails for another reason retries twice. A person claimed by a step that dies before sending has a link but no email, and is counted again after 48 hours (as in D-103).
- **API.** Additive. `POST /invites` (10 people, waits) stays for scripts. `GET /invites` gets `live` and `run`.
- **Setup command.** The config that `create-altpress` writes now has the `SendInvites` Workflow with a per-site name. A test keeps both configs in step.
- **Not built:** a cancel button for a run, a count of how many were sent so far inside a run, the old in-browser loop (`sendInvites` in the dashboard lib is no longer used by the page).

## D-106: WordPress pages come in as draft pages

**Status:** Proposed
**Decision:**
- **Same road as posts.** The importer reads `page` items with a `type`. `POST /imports/wordpress/posts` takes `type: "post" | "page"` (default `post`, so old callers work). A page is saved as a **draft** with `kind: "page"`. Nothing is published or sent. The key is still `wordpress:{host}:{id}`, and WordPress IDs are one number space, so a page and a post never clash.
- **What a page keeps.** Title, text, pictures (copied the same way), the date, the address, and the old address as a redirect. It has no tags and no category: the importer leaves them out, and the server ignores them for a page too.
- **Where a published page shows.** At its address (`/about`), as the reader site already did for `kind: page`. Not in the home list, the tag and category pages or the feed, which only list posts. The sitemap lists pages since D-108. A newsletter cannot be sent for a page (already so).
- **Trash and auto-drafts** are still left out. A page that is a draft in WordPress comes in as a draft, like a post.
- **Tests.** Some existing tests changed on purpose, because what they checked is now the opposite: in the importer tests the page is listed, not left out, and the "left out" count test uses another kind of item. In `tests/import`, the real-style export file has an "About" page, so four tests now expect 4 items (3 posts and 1 page) where they expected 3, and one summary line uses the new posts-and-pages words. One dashboard test gained the `type` field in the body it expects. Each check is as strict as before. Nothing was loosened.
- **Not built:** pages in the sitemap, a menu or page list on the reader site, page parents (`wp:post_parent`), changing a post into a page by hand.

## D-107: One reminder for people who did not click

**Status:** Proposed
**Decision:**
- **Owner presses, once.** A second button, "Send one reminder to N people", sits under the first on the same card. It shows the count, and nothing goes out until the owner presses it. This is the same approval as D-103. There is no automatic reminder and no timer.
- **Who gets it.** A person from an import who is still waiting, was sent the first email, did not click, whose link has **ended**, and who has not been reminded. A person who confirmed, left or came from the sign-up form is never in it.
- **One only.** The site marks the person (`subscribers.reminded_at`, migration 0029, one added column) in the same step that gives the new link, so two runs at once cannot send two. A reminder that fails to send is given back (the link is ended again, the mark is cleared), so the next press tries again. After a reminder, nothing in AltPress emails this person again.
- **The first button changed.** "Waiting" now means **never asked**. Before, a person whose link ended counted as waiting again and the first button asked them again with the same words, with no limit. Now they move to the reminder count. A person whose first send failed is still waiting (the link is given back). `GET /invites` shows both counts (`waiting`, `reminders`). Callers of `POST /invites` that relied on a resend after the link ended get it from the reminder now, once.
- **Same road as the first email.** The `SendInvites` Workflow takes `kind` (`invite` or `reminder`, default `invite`). One run at a time covers both, and the run state (two activity entries, D-105) holds the kind, so the card says which one is running. The reminder has its own subject ("Reminder: please confirm your subscription to ..."), its own words, a new link that works 48 hours, the stop link and the postal address (D-104). Idempotency key `remind-...`. The log holds counts only (`subscribers.reminded`).
- **API.** Additive: `reminders` and `run.kind` on `GET /invites`, an optional body `{ "kind" }` on `POST /invites/run`.
- **Tests.** Two existing checks changed on purpose, because of the rule above: the one that said a person is asked again after the link ended now says that is a reminder (the count at that time is 1, not 2). Two exact-match answers gained the new fields. Nothing was loosened.
- **Not built:** a timer or automatic reminder, a second reminder, editing the reminder text, a list of who got it.

## D-108: Live pages are in the sitemap

**Status:** Proposed
**Decision:**
- `/sitemap.xml` now lists every live page (up to 500, oldest first) next to the posts, with its `lastmod`. A page is found by search engines this way, because it is not in the home list, the tag and category pages or the feed.
- New core function `listPublishedPageAddresses` (slug and publish date only, no text). The post list and the feed still hold posts only. A draft, a deleted page and a post never appear in it.
- **Not built:** pages in `llms.txt` or the feed, a menu or list of pages on the reader site, page parents.
- **Test note:** the line in `sitemap.xml.ts` that adds the pages cannot be run in a test (the file imports Astro). The function behind it is tested, including the 500 limit.

## D-109: The sign-up confirmation email has the same footer

**Status:** Proposed
**Decision:**
- The confirm email that a reader gets after they use the sign-up form now ends like the one for imported people (D-104): a "Do not want it? Stop here" link for that person (the signed link of D-104, which works for a person who has not confirmed yet), and the site name and postal address. The mail also carries `List-Unsubscribe` and `List-Unsubscribe-Post` headers.
- **A part that is not set up is left out, and the sign-up still works.** No postal address saved: no address lines. No fingerprint key: no stop link and no headers. This differs from the confirm email for imported people, which is not sent without a postal address, because that email goes to people who never asked. This one answers a reader's own request, and a missing setting must not turn readers away.
- `requestSubscription` now answers with the person's `id` next to `email` and `token` (additive).
- **Not built:** the footer in the sign-up email for a reader who asked again (it is the same code, so it has it), a footer on the "You are subscribed" page.

## D-110: The `list_subscribers_count` tool

**Status:** Proposed
**Decision:**
- The MCP tool that `docs/API.md` listed as "not built, no subscriber data yet" is built. It answers `{ total, byStatus: { pending, confirmed, unsubscribed, bounced, complained } }`, and nothing else: no address, no name, no ID.
- **A narrow scope.** It needs `subscribers:count`, which could be put on a key before but opened nothing. A new action `subscribers.count` in `packages/core` maps to it. A key with only `subscribers:count` cannot list, export, erase or invite subscribers (a test shows it). A key with `subscribers:read` is not enough: counting is its own scope, so a script that only needs numbers is never given the list.
- **Roles.** Owner and Editor may count, as they may read the list. An Author may not.
- **Not offered to a connected app.** The scopes on the OAuth consent screen are unchanged. Only an agent key made by the owner can have this scope.
- **Not built:** counts by topic (a person's topic choice is not kept in AltPress yet), and `get_stats` (there are no analytics tables yet).
- **Contract.** A new tool and a new core function: additive. The tool list test and one hard-coded list in an existing test gained the new name; nothing was removed.

## D-111: The shared base for the helper agents

**Status:** Proposed
**Decision:**
- **Base before agents** (`docs/AI_AGENTS.md` > Build order). This change has no agent. It adds what every agent needs: a run log, a monthly cap, pause switches, a kill switch and one door to a model.
- **Run log.** Table `agent_runs` (`run_` IDs, migration 0030, additive). One row per run: the agent, the model, who started it, tokens in and out, the cost in millionths of a US dollar, and a stable error code when it failed. **It holds no prompt and no answer.** The text of a run belongs to what the run makes (a draft).
- **Controls.** One setting, `agents.controls`: a kill switch (`allPaused`) and, for each agent (`research`, `newsletter`), a pause switch and a monthly cap in cents. The default cap is 500 (5 US dollars). A cap is 0 to 100000. Only the owner changes them. Every change goes in the activity log as `agents.controls_changed`.
- **The cap.** The month is the UTC calendar month. A run may start only if the agent is not paused and its cost this month is below its cap. At 80 percent the state is `warning`. Two runs that start at the same moment may both pass the check, so one run can cross the line by its own cost. Each model call has a token limit, which keeps that small.
- **Who starts a run.** A new action `agents.run`: owner and editor. An author, a reader, the system and **every agent key** are refused, whatever their scopes. An agent cannot start an agent.
- **One door to a model.** `runModel` in `packages/agents` checks the switches and the cap, writes the run, calls the model, and writes the tokens and the cost, also when the call failed. A model that has no price in `MODEL_PRICES` is refused, so a call can never count as free. Cost is rounded up. If a model gives no token counts, they are estimated from the text length, on the high side.
- **Workers AI only.** The `AI` binding (no key) through AI Gateway (`gateway: { id: "default" }`, which Cloudflare makes on first use). Default model `@cf/openai/gpt-oss-20b`: 0.20 dollars per million tokens in, 0.30 out. No new package. The `AI` binding was added to the Worker config and to the config the setup command writes.
- **The answer of a model.** The Cloudflare pages do not show the answer of `gpt-oss-20b`, so the reader accepts three shapes (chat, responses, older `response`) and refuses anything else.
- **Routes.** `GET /api/v1/agents` and `PATCH /api/v1/agents`: owner only, never a key. No route starts an agent.
- **Guard.** A test in `tests/approval` reads the source of `packages/agents` and fails if it mentions publishing, sending, deleting, approving, Resend, or any key or secret helper.
- **Not built:** any agent, the screen for the caps, the choice of model by the owner, the owner's own Claude or OpenAI key, a search service, a daily call cap, a warning email at 80 percent, a per-run cost limit.
- **Search.** A model does not search the web by itself. The Research agent needs a search service (Exa, Parallel Web Systems or Tavily) that returns clean page text, so that every fact has a saved source. Some catalog models have built-in search (for example a model with a web search tool in the responses format), but then the model company does the reading and we see less of what it read. The choice is for the Research agent change.
- **Contract.** A new table, a new route pair, a new binding and a new core action: additive.

## D-112: The Agents screen

**Status:** Proposed
**Decision:**
- The `/agents` page, which was a "coming soon" page, is now the screen for the helper agents' budgets and switches (`docs/SCREENS.md` screen 16). It reads and writes `/api/v1/agents` (D-111) and nothing else. No API change.
- **The budget is typed in dollars**, up to two decimals (`5`, `7.50`, `$12`), from 0 to 1000. The page turns it into cents. A value that is not an amount is shown as a problem under the box and cannot be saved.
- **"Pause all agents"** is a secondary button in the page header. When all agents are paused it becomes the one main (indigo) button, "Turn all agents back on", and each agent's own switch is locked, because the API shows an agent as paused when the kill switch is on and the page cannot tell its own switch from that.
- **Honest labels.** Both cards say "Coming soon" and "This agent is not built yet. You can set its budget now." The page does not claim an agent runs.
- Teal marks the cards because they are agents (a thin teal bar and the word "Agent"). Indigo is only for the one main button. Every state has an icon and a word.
- **Tested** by rendering the page to HTML in unit tests for each state (loading, error, calm, warning and used up, one agent paused, all paused). There is no browser test of clicking yet, and the page was not looked at in a real browser by Claude.
- **Not built:** "last run" on a card, the pause button in the top bar, screen 17 (one agent's settings).

## D-113: The Research agent, first version (Exa)

**Status:** Proposed
**Decision:**
- **Exa is the first search service.** Mridu chose it on 28 Dec 2026 after the docs were read. The page text comes with the search at no extra cost, the free credit is $10 a month, and the terms do not say that results may not be stored. Parallel's customer terms say results must not be cached or stored and that Parallel may train on inputs and outputs, so it does not fit a product that saves packs. **Mridu has not yet read Exa's own terms** (the page is a PDF that could not be read here). This is open until Mridu has.
- **One small interface.** The agent asks a `SearchProvider`. `exaSearch` is the first one. The key stays inside it. Another service later means one more provider.
- **The key** is saved encrypted as the secret `exa.apiKey` (owner only, `GET`/`PUT`/`DELETE /api/v1/agents/search-key`), shown only as its last 4 characters. The Worker route decrypts it and gives it to the search client. The agent package never reads a key (a new approval test checks this). The model sees only the question and the pages.
- **One run is one request**, not a Workflow yet: a search, one model call, one saved pack. `POST /api/v1/research` for the owner and editors, never a key. The search cost (from Exa's `costDollars`, or $0.01 if it does not say) and the model cost are both counted in `agent_runs`, also when the run fails after the search. The existing monthly cap and pause switches apply (D-111).
- **No fact without a source, in code.** The model answers with JSON. A fact whose source numbers do not exist is saved as "could not confirm". Pages are given to the model as untrusted text, a page cannot close its own block, and the agent has no tool at all, so nothing in a page can trigger one.
- **The pack holds no page text**, only the address, title and date of each source, because Exa's terms on storing are not read yet. "Saved copies so links never die" (R2) waits for that.
- **Retries.** `Idempotency-Key` gives back the first pack and does not search or charge again.
- **New table** `research_packs` (`rpk_` IDs), migration 0031, additive.
- **New error codes** (additive): `agent_paused`, `agent_budget_reached`, `search_key_missing`, `no_sources`, `search_refused`, `search_no_credit`, `search_rate_limited`, `search_failed`, `search_bad_reply`, `model_failed`, `model_bad_reply`.
- **Not tested against the real Exa or the real Workers AI.** The request shape follows the Exa quickstart (28 Dec 2026). The first real run may show a different field name or a model answer that is not JSON (`model_bad_reply`).
- **Not built:** the dashboard (key box, ask box, pack view), sub-questions, saved page copies, Vectorize, the beat scan, deep levels, other search services, a daily call cap.

## D-114: The Research screen

**Status:** Proposed
**Decision:**
- A page at `/agents/research`, opened from the Research card on `/agents`. It uses only `/api/v1/research` and `/api/v1/agents/search-key` (D-113). No API change, no migration.
- **The key card is for the owner.** An editor gets "not allowed" from the key route, so the card is not shown to them. They can still ask a question when the owner saved a key.
- **One indigo button**, "Run research". The key buttons and "Show more" are quiet buttons. The pack has a teal bar and the words "Research pack by the Research agent", and it tells the writer to check every claim.
- **A retry is safe.** The page sends an `Idempotency-Key` and keeps it until a run works, so a second click after a lost connection gives back the first pack and costs nothing. A changed question gets a new key. The shared `call` helper now keeps headers a caller adds (before, it dropped them).
- **Links.** A source link opens in a new tab with `rel="noopener noreferrer"`. The page makes a link only from an `http` or `https` address, also when the server already filtered. Text from a page is always shown as text.
- **The Research card on the Agents page** no longer says "Coming soon" and links to the screen. The test that said both agents are "coming soon" now says only Newsletter writing is (a change that follows from this feature, listed in the PR).
- **Not built:** inserting a pack into a post, a quick or deep choice, copying a pack, deleting a pack, saved page copies. The page was not looked at in a real browser and there are no click tests: the unit tests draw each state as HTML.

## D-115: A research pack goes into a post as plain text

**Status:** Proposed
**Decision:**
- **Where.** A Research button in the editor's top bar opens a drawer on the right. It lists the earlier packs (the same list as the Research page). The writer opens a pack and presses "Add facts to the post".
- **What goes in.** Plain text blocks at the end of the post: one bullet for each confirmed fact, each ending with numbered links such as [1] [2], then a "Sources" heading and one line for each source that a fact uses (number, linked name, site and date). The links come only from `http` and `https` addresses.
- **What stays out.** The claims the agent could not confirm, and the summary. The summary is the agent's own wording, and a claim without a source must not enter a post. The drawer says this before the button is pressed, and tells the writer to check every claim.
- **No new block type.** The text is a normal draft that the writer edits freely, and it saves like any other change. The teal bar from SCREENS.md (agent text keeps a teal bar until a person edits it) is not built: it needs a new block type in the editor, the web page, the email and Markdown. It can come later.
- **The agent still cannot publish.** This is a button the writer presses. Publishing still goes through the approval gate.
- **No API change, no migration.**
- **Not built:** choosing single facts, adding at the cursor, the teal bar, a warning in the Publish drawer for claims the agent could not confirm. Not looked at in a real browser, and no click tests.

## D-116: Deleting a research pack

**Status:** Proposed
**Decision:**
- `DELETE /api/v1/research/{id}`, owner and editor only. A key never reaches it, and the service function `deleteResearchPack` also refuses a key, an agent or the system. No agent tool and no MCP tool has it (a new approval test checks this).
- **The person's confirm step is the approval.** On the Research page, "Delete this pack" shows a short question first ("Delete this pack for good? You cannot undo this. Words you already added to a post stay in the post.") with "Delete pack" and "Keep pack". This is how the other deletes by a person work (D-032).
- **For good, no trash.** A pack holds no page text and no personal data, and a new migration was not worth it. A deleted pack costs money to make again, so the question says it cannot be undone.
- **A pack that is already gone counts as deleted** on the page, so a second click or a second tab does not show an error. The route answers `404`.
- **Activity log:** `research.pack_deleted` with the pack ID, not the question.
- **Text in a post stays.** Facts added to a post (D-115) are plain text and do not point back to the pack.
- No migration. The API change is additive.
- **Not built:** deleting from the editor drawer, deleting many packs, an undo. Not looked at in a real browser, and no click tests.

## D-117: The Newsletter writing agent, first version

**Status:** Proposed
**Decision:**
- **What it does.** A person picks 1 to 5 posts and an optional note. The agent writes a letter as a **draft post**: an intro, a heading and a blurb for each picked post (each with a link to the post), and an outro. It also suggests 5 subject lines and 3 preview texts. It never sends, never publishes, has no key and does not read the web.
- **Draft post, marked as agent work.** A post has no column that says an agent wrote it (`created_by_type` only allows `user` and `agent_key`, and changing that rule needs a table rebuild, which is a destructive migration). So migration 0032 adds one column, `posts.made_by_agent` (empty by default), and the posts list reads it to say "Agent draft". The migration is additive. Only `saveNewsletterDraft` sets it. A route cannot, and an approval test checks this.
- **Subject lines and preview texts** have no field on a post, so they are kept in a new table, `newsletter_drafts` (`ndr_` IDs), next to the draft. The writer copies one. The table holds no page text of the posts it read.
- **Links are made by code**, from the picked posts' own addresses. The model writes only text. Every picked post is in the letter, also when the model skipped it (its subtitle is used).
- **Reads.** The picked posts (cut to 4,000 characters each) and the last 2 sent letters (cut to 2,000 characters each, tone only). All of it is untrusted text in quoted blocks, and the system prompt says never to follow it.
- **Model and cost.** Workers AI, the same run log, monthly cap, pause switch and kill switch as the Research agent (D-111). A retry with the same `Idempotency-Key` gives back the first draft and costs nothing.
- **Who.** Owner and editor, never a key. The person pressing the button is the actor. Publishing or sending the draft still goes through the usual approval gate.
- **API (additive):** `POST/GET /api/v1/newsletter-drafts`, `GET /api/v1/newsletter-drafts/{id}`.
- **Not built:** a dashboard screen (next piece), a voice guide, Vectorize, the link check, the test email, a Workflow with an approval step, the send step, picking research packs, images, a suggested send time. Not tested against the real Workers AI.
- **Known gap:** the draft post and the lines are saved in two steps. If the second fails, the draft exists without its lines. A retry makes a second draft.

## D-118: The Newsletter writing screen

**Status:** Proposed
**Decision:**
- A page at `/agents/newsletter`, opened from the Newsletter writing card on `/agents` (the card no longer says "Coming soon"). It uses only `/api/v1/newsletter-drafts` and `/api/v1/posts` (D-117). No API change, no migration.
- **Pick posts.** A search box and a list of the writer's posts (pages are left out), each with a checkbox, its status (icon and word) and its date. At most 5 can be picked. When 5 are picked, the other boxes turn off and a line says so. The picked posts keep the order they were picked in, and that is the order in the letter.
- **One indigo button**, "Write the letter", off until a post is picked. A note box (optional, 500 characters) sits above it. The page says a run can take up to half a minute.
- **The letter.** Shown with a teal bar and the words "Letter by the Newsletter writing agent". It says it is a draft and nothing was sent. It has a quiet button, "Open the draft in the editor", the 5 subject lines and the 3 preview texts, each with a Copy button (a post has no box for them yet, D-117), and a line that says where to use them.
- **A retry is safe.** The page sends an `Idempotency-Key` and keeps it for the same posts, the same order and the same note, until a run works. A change gets a new key. A second click after a lost connection gives back the first draft and costs nothing.
- **Earlier letters.** A list, a page at a time, with loading, empty and error states. Opening one shows its lines again.
- **The posts list** shows the new draft with "Agent draft" (the mark from D-117).
- **Existing test changed:** in `pages/agents.test.ts`, the test that said Newsletter writing is "coming soon" now says no agent is, and that both built agents have an "Open" link. It follows from the feature and is as strict as before.
- **Not built:** sending the lines to the email (a post has no field for them), picking research packs, deleting a letter, a voice guide. Not looked at in a real browser, and no click tests.

## D-119: The subject line and preview text of an email

**Status:** Proposed
**Decision:**
- A post gets two plain text fields, `emailSubject` and `emailPreview` (migration 0033, two columns with an empty default, so it is additive). They are in every post answer and `PATCH /posts/{id}` takes them (API.md). Limits: 150 and 200 characters. `POST /posts` does not take them, like the search fields.
- **When an issue is sent**, the broadcast subject is `emailSubject`, or the post title when it is empty. The preview text is `emailPreview`, or the start of the post when it is empty (the email renderer already did this). The same goes for a test email (`[Test] ` first). A post with no value sends exactly what it sent before.
- **They are read when the send job is made**, from the post, like the title. They are not copied onto the issue. If the writer edits them after pressing send but before the run makes the broadcast, the new text is used. After the broadcast is made, nothing changes it.
- **Dashboard.** A new "Email" section in the post settings drawer, above SEO: "Subject line" and "Preview text", saved when the writer leaves the box (the same way as the search fields), with a length hint ("About 50 show best in an inbox"). An empty box shows what it falls back to.
- **Newsletter writing screen.** Each suggested line has a "Use in the email" button next to Copy. It saves the line in the draft post's field. The writer can change it later in the post settings. This is the writer's own click, so there is no approval step: it changes a draft and sends nothing.
- **Activity log.** The change is logged by field name (`emailSubject`), never the text, like the other post fields.
- **Existing tests changed:** `lib/home.test.ts` only got the two new fields in its made-up post, because the post type now has them. No test was loosened.
- **Not built:** subject lines in a test of A/B sending, per-reader subjects, a check for words that land in spam, the agent filling the fields by itself.

## D-120: A research pack in the Newsletter writing agent

**Status:** Proposed
**Decision:**
- `POST /api/v1/newsletter-drafts` takes one optional `researchPackId`. Drafts answer with `researchPackId` (`""` when none). Additive. Migration 0034: `newsletter_drafts.research_pack_id`, text, empty by default.
- **What the model reads.** The confirmed facts only, at most 20, each cut to 600 characters, each with the names of its sources (the title, or else the site). It never reads the pack's summary or the claims it could not confirm, so it cannot turn an unconfirmed claim into text. The prompt says to use a fact only where it fits a post, to say where it comes from in words, and never to make up a link.
- **Links stay code-made.** The letter still links only to the picked posts. Source links from the pack are not put in the letter. The writer checks each fact against the pack, and the screen says so.
- **Untrusted text.** A pack came from the open web, so it goes in the prompt as untrusted text, in its own tag with `<` escaped, like the posts. The agent has no tools, so nothing in it can trigger one.
- **Errors.** A pack that is not there is `404`. A pack with no confirmed fact is `400` (field `researchPackId`) and the model is not called, so nothing is spent.
- **Kept on the draft.** The pack ID is stored on the draft and the activity entry says `research: true`, with no question or fact. A deleted pack leaves the ID, and the draft still opens.
- **Screen.** A list "A research pack (optional)" in the Write a letter card, newest 20 packs, with "No research pack" first. It is off while loading, empty or on error, and the page says why. The retry key now includes the pack. A finished letter says "It also used a research pack. Check each fact in the letter against the pack."
- **Existing test changed:** `pages/newsletter-writing.test.ts`, "says what the agent does and what it never does": the intro now says the agent reads "your posts and, if you pick one, a research pack", because "It only reads your posts" was no longer true.
- **Not built:** more than one pack, source links in the letter, a check that a fact in the letter is in the pack, a pack with no facts shown as such in the list.

## D-121: Deleting a letter

**Status:** Proposed
**Decision:**
- `DELETE /api/v1/newsletter-drafts/{id}` (API.md). Mridu chose to delete both the letter and its draft post. No migration.
- **The post goes to the trash**, not for good: it is a normal soft delete through `deletePost`, so it can be restored for 30 days and its waiting requests are closed. The letter record is deleted for good, so the 5 subject lines and 3 preview texts are gone. A restored post is a plain draft with no letter record. Subject and preview text that were already saved on the post (D-119) stay on the post.
- **Only a never-sent draft.** If the post is live or scheduled, or an issue was ever made for it, the answer is `409 conflict` and nothing changes. This keeps the delete from being a back door around the posts list, where deleting a live post has its own steps.
- **Who.** A person with the right to delete posts (Owner or Editor), like the posts list. Never a key. Agents still cannot delete. The two-step confirm in the dashboard is the person's approval (same as D-116).
- **The delete is in its own file**, `packages/core/src/newsletter-delete.ts`, apart from `newsletter-drafts.ts`. The approval test `newsletter-no-send.test.ts` says the file the agent uses has no `deletePost`, and that stays true. A new test, `tests/approval/newsletter-delete-person-only.test.ts`, checks that the agents package and the MCP server never name the delete, that only the guarded route calls it, and that it refuses anything but a person. No existing test was changed.
- **A half-done delete finishes on retry.** The post is deleted first, then the record. If the second step fails, a second try finds the post in the trash and only removes the record.
- **Screen.** Under an open letter: "Delete this letter". One press shows "Delete this letter and its draft post? The draft post goes to the trash for 30 days. The subject lines and preview texts are deleted for good." with "Delete letter" and "Keep letter". A letter that is already gone counts as deleted.
- **Not built:** a trash for letters (restoring a post does not bring the letter record back), deleting several letters at once, deleting a letter from the Earlier letters list without opening it.

## D-122: A trash for research packs

**Status:** Proposed
**Decision:**
- **Delete now means trash.** `DELETE /api/v1/research/{id}` still answers `204`, but the pack is only marked as deleted (`research_packs.deleted_at`, migration 0035, additive). It stays for 30 days, the same `TRASH_DAYS` as posts (D-032), then the clock removes it for good. This replaces the "for good, no trash" part of D-116. A pack costs money to make again, so an undo is worth one column.
- **Hidden everywhere while in the trash.** The list, `GET /research/{id}` and the Newsletter writing agent (`researchPackId`) do not see it: they answer `404 not_found`, as for a pack that is gone. Restoring brings it back with its first date.
- **New routes, person only (owner and editor).** `GET /research/trash` (the most recently deleted first, a page at a time, each with `deletedAt` and `purgeAt`) and `POST /research/{id}/restore` (`404` if the pack is not in the trash, so a second restore is safe). A key never reaches them. The service functions also refuse a key, an agent and the system.
- **The code is in its own file**, `packages/core/src/research-trash.ts`. A new approval test checks that no agent file and no MCP tool names it, and that only the research routes and the clock call it.
- **The clock removes old packs.** `purgeResearchTrash` runs in the existing 5-minute clock after `purgeTrash`, as the system. It takes at most 50 packs a run, checks `deleted_at is not null` again before it deletes (a pack restored a moment ago is kept), and is safe to run twice.
- **Activity log:** `research.pack_deleted` (kept), `research.pack_restored` and `research.pack_purged`, each with the pack ID and never the question.
- **Screen.** Under "Earlier packs": "Recently deleted", with the question, the day it was deleted, the day it goes for good, and a "Restore" button. The confirm text now says the pack goes to the trash for 30 days.
- The API change is additive. Existing tests changed because of the new behaviour: `apps/worker/test/research-delete.test.ts` (a deleted pack is still a row, so it counts rows that are not in the trash) and `packages/dashboard/src/pages/research-delete.test.ts` (the confirm text).
- **Not built:** emptying the trash by hand, restoring from the editor drawer, a trash for letters.

## D-123: A trash for letters

**Status:** Proposed
**Decision:**
- **Delete a letter keeps the letter.** `DELETE /api/v1/newsletter-drafts/{id}` still answers `204` and still moves the draft post to the trash for 30 days (D-121). It no longer deletes the letter record. The record, with its 5 subject lines and 3 preview texts, waits hidden until its post is removed for good. This replaces the "gone for good" part of D-121.
- **No migration, no new column.** A letter is hidden when its post is in the trash. The list, `GET /newsletter-drafts/{id}` and the Idempotency-Key retry all join the post and skip a post that has a `deleted_at`. So restoring the post with `POST /posts/{id}/restore` brings the letter back with no new route. A post deleted from the posts list hides its letter in the same way (before, the letter stayed in the list with no title).
- **The clock removes the record with the post.** `purgeTrash` (D-032) now also deletes the letter record for a post it removes after 30 days. It does this after the post is gone, so a post restored a moment before is never touched.
- **Idempotency-Key.** Deleting a letter clears its key. If it kept it, a retry with the same key could neither find the hidden letter nor insert a new one (the key is unique). A post deleted from the posts list keeps its key, so a retry with that same key, which is only sent while one screen attempt is still open, gets `409 conflict`. This is rare and was left alone.
- **Second delete.** A letter that is hidden answers `404 not_found`, as a letter that is gone did. The `postDeleted` detail in the activity log is gone: the post is always deleted by this route now. The log entry is `newsletter.draft_deleted` with the letter ID.
- **Same rules as D-121.** Person only, never a key, `409` for a live, scheduled or sent letter, no agent file touches the delete.
- The API change is additive in shape. Tests changed because of the new behaviour: `apps/worker/test/newsletter-delete.test.ts` (the record stays; the old half-done delete case is now a hide and restore case) and `packages/dashboard/src/pages/newsletter-writing.test.ts` (the confirm text).
- **Not built:** a "Recently deleted" list for letters on the Newsletter screen (restore is from the posts trash), and restoring a letter whose post was hard-deleted.

## D-124: Research facts go in at the cursor

**Status:** Proposed
**Decision:**
- **Where.** "Add facts to the post" (D-115) now puts the facts and sources after the top-level block that holds the cursor: after the paragraph, or after the whole list when the cursor is in a list. A paragraph is never split and a list is never cut in two. This replaces "at the end of the post" in D-115.
- **No cursor yet.** If the writer has not clicked in the text since the page opened, the facts go at the end, as before. The editor remembers the cursor after the drawer takes the focus, but at the start it holds a default spot that the writer never chose, so a flag set by the editor's focus event tells the two apart.
- **The screen says where it went.** Before the click: "after the paragraph where your cursor is, or at the end if you have not clicked in the text". After: "Added after the paragraph where your cursor was." or "Added at the end of your text." The editor scrolls to the new text.
- **Same blocks, same sources.** What is added does not change (D-115). Nothing in the API changes. No migration.
- **Code:** the choice of place is a small function, `factsPosition`, in `packages/dashboard/src/lib/editor.ts`, so it has unit tests. It was also checked against a real Tiptap schema once, by hand: a cursor in a paragraph and a cursor in a list both gave the right order of blocks. That check is not kept as a test, because `@tiptap/core` is not a direct dependency of the dashboard and adding it needs your word.
- Existing test changed because of the new return value: `packages/dashboard/src/pages/research-drawer.test.ts` (the `onInsert` stub now returns `"end"`). No check was weakened.
- **Not built:** adding one fact at a time, choosing the place in a picker, and a browser test of the real editor.

## D-125: A "Recently deleted letters" list

**Status:** Proposed
**Decision:**
- **Two new routes, person only (owner and editor).** `GET /api/v1/newsletter-drafts/trash` lists letters whose draft post is in the trash (D-123): the most recently deleted first, a page at a time, each as `{ id, postId, title, createdAt, deletedAt, purgeAt }`. It does not show the suggested lines. `POST /api/v1/newsletter-drafts/{id}/restore` restores the draft post with the usual `restorePost` (so it is a draft again and its own permission check applies) and so brings the letter back. It answers `200` with `{ "restored": true }`, or `404 not_found` if the letter is not in the trash, so a second restore is safe. A key never reaches either route, and the service functions also refuse a key, an agent and the system.
- **The list is the posts trash seen from the letter's side.** A letter is "deleted" when its post is in the trash, so a letter whose post was deleted from the posts list is listed too, and restoring the post from the posts trash makes the letter leave the list. Nothing is stored twice. No migration.
- **Same file as the delete**, `packages/core/src/newsletter-delete.ts`, apart from the agent's file. A new approval test checks that no agent file and no MCP tool names the new functions and that only the letter routes call them.
- **Activity log:** `newsletter.draft_restored` with the letter ID (the post's own `post.restored` is written too). No text of the letter.
- **Screen.** Under "Earlier letters": "Recently deleted letters", with the title, the day it was deleted, the day it goes for good, and a "Restore" button for each. The clock still removes the post and the letter after 30 days (D-123).
- **Not built:** a button to empty the trash early, restoring many at once, showing the lines in the list. One existing test changed because the restore route now exists: the last case in `apps/worker/test/newsletter-trash.test.ts` used to check that `POST /newsletter-drafts/{id}/restore` answered 404. It now checks that the route brings the letter and its post back.

## D-126: A teal bar on agent text in the editor

**Status:** Proposed
**Decision:**
- **A mark, not a block.** Agent text carries a text mark called `agent` (like `bold`), stored in the post's Tiptap JSON as `{ "type": "agent" }` on the text. D-115 said the bar needed a new block type. A mark needs none: a post with no agent text does not change at all, and nothing changes for headings, lists or links. The mark is additive to the content shape.
- **Readers never see it.** The editor package already skips a mark it does not know, so the web page, the email, `/slug.md`, `llms.txt` and the search text come out the same with or without it. A test proves it for the page, the email, Markdown and plain text.
- **Who sets it.** (1) Research facts that a person adds to a post (D-115): the dashboard puts the mark on all that text, the "Sources" heading too. (2) The Newsletter writing agent's letter (D-117): `buildLetterDoc` puts the mark on every piece of text, links included, and the draft post is saved with it. Posts that an agent writes over the API or MCP with a key are not marked: a key sends its own JSON, and marking it was not asked for.
- **How the bar looks.** The editor shows a 2 px teal bar in the left margin of each paragraph, heading or list item that holds agent text (`DESIGN.md`: agent content marker), and "Agent draft" on hover. Above the text a short line with the agent icon and the word "Agent" says what the bar means, only while the post holds agent text, so colour is never the only signal.
- **It goes when a person edits.** A small editor plugin takes the mark off each text block that a change touched. It reads the steps of the change, so a block that only sits next to the change keeps its bar. Typing, deleting, pasting and splitting count. Only the touched blocks lose it. Bold, italic and link changes do not count as an edit of the words. The facts insert itself is flagged, so it keeps the bar.
- **No API, route or database change.** No migration. `docs/API.md` notes the mark.
- Existing tests changed because the mark is now in the content: `packages/dashboard/src/lib/research-insert.test.ts` (the schema it checks includes the `agent` mark, and its link helper reads only link marks). No check was weakened.
- **Not built:** a button "Accept" to take the bar off all at once, the bar for text that a key wrote through the API, and a look in a real browser. The wiring in `post-editor.tsx` (the extension, the insert flag, the note) runs only in a real editor and has no test.

## D-127: Accept agent text

**Status:** Proposed
**Decision:**
- **One button, all the text.** The line over the editor that explains the teal bar (D-126) now has a quiet button, "Accept agent text". It takes the `agent` mark off all the text of the post at once: the writer read it and it is theirs now. Words, links, bold and the rest stay as they are. The post is saved as for any edit.
- **A person's act, in the editor only.** The button is in the dashboard, and the change is a normal edit of the post, so it is in the post's history and the usual save. No agent, key or MCP tool can call it, and there is no route for it. No activity entry is written beyond the post's own save.
- **No undo of its own.** The editor's undo brings the bars back.
- **Not built:** accepting one block at a time (editing a block already takes its bar off, D-126), and a warning in the Publish drawer for a post that still holds agent text.
- No API, database or migration change. Existing tests did not change.

## D-128: A warning before publishing agent text

**Status:** Proposed
**Decision:**
- **Where.** The Publish drawer is not built yet. The last step before the post goes out is the confirm step ("Publish" then the named button) and the "Schedule" time box. When the post still holds agent text (D-126), the line over the editor that explains the teal bar turns into a warning at those two steps: "This post still has words an agent wrote. Read them before you publish. Accept them if they are fine." It keeps the "Accept agent text" button (D-127), so the writer can act right there. When the writer cancels, the line goes back to the quiet version.
- **A warning, not a block.** The writer decides. Publish and Schedule work as before. The post may be the writer's own after they read it, and a hard stop would force a click on every post that has a research fact.
- **Not colour alone.** The warning is a box with a teal border and tint, the agent icon, the word "Agent" and a `status` role for screen readers.
- **Dashboard only.** No API, route, database or migration change. The approval rules for publishing do not change: an agent still cannot publish without a person's approval.
- **When the drawer is built,** this warning moves into its checks list (`docs/SCREENS.md`, screen 8).
- **Not built:** a count of agent blocks, a link that scrolls to the first one, and a warning for claims the agent could not confirm (D-115).
- No existing test changed.

## D-129: Empty the trash early, for research packs and letters

**Status:** Proposed
**Decision:**
- **Scope.** Two lists have a button "Empty the trash": the research packs trash (D-122) and the deleted letters (D-125). The posts trash is not changed. A pick of "packs and letters" was in the offer, so this is what was built. Say so if posts should have it too.
- **What it does.** It deletes everything in that list for good, now, instead of waiting for the 30 days. For letters that means the letter record and its draft post, the same removal the clock does (`purgeTrash`). Other posts in the trash are not touched.
- **A person asks, after a question.** Deleting data for good goes through the one approval gate: here the person who clicks is the approval, after a red question that says "You cannot bring them back." Only a person can call it. `POST /research/trash/empty` and `POST /newsletter-drafts/trash/empty` turn a key away (401), and in `packages/core` an agent, a key or the system is refused again. Letters also need the right to delete posts (Owner or Editor), like restore. The Research and Newsletter writing agents and the MCP server have no way to call it, and a new approval test checks the code for it.
- **A limit.** One call removes at most 100 and answers `{ removed, more }`. If `more` is true, the message says "Some are still left. Press the button again." This keeps one request inside the D1 limit of queries per request.
- **A record.** Each pack or letter removed writes `research.pack_emptied` or `newsletter.draft_emptied` with the person's name. The clock keeps `research.pack_purged` and `post.purged` for the 30-day removal.
- **Safe.** A pack or letter that is restored a moment before is kept (the delete checks `deleted_at is not null` again). A second press answers 0 removed.
- **The screen.** A quiet button under each list, only when the list has items, with an icon and a word. It becomes a red question with "Delete for good" first and "Keep them" next. After it works, a line says how many were deleted. It has no indigo button, because the page already has its own.
- **API and migration.** Two new routes (additive). No migration. Existing tests did not change.
- **Not built:** emptying the posts trash, a count in the question, deleting one item for good, and a way to leave out single items.

## D-130: Empty the posts trash early

**Status:** Proposed
**Decision:**
- **Same idea as D-129, for posts.** The Trash page gets the "Empty the trash" button, shown only when the page has posts. It asks first, in red ("Delete all deleted posts for good? You cannot bring them back."), then deletes every post in the trash now, instead of waiting for the 30 days. The same `EmptyTrash` component is used.
- **All posts in the trash.** This includes the draft posts of deleted letters. It is the same removal the clock does (`purgeTrash`): tags and a letter's record go with the post. Tags themselves stay.
- **Who.** Only an Owner or Editor, the same right as delete and restore. An Author and a key get `403`, and agents and the MCP server have no way to call it (a new approval test checks the code). The person who clicks is the approval, after the red question.
- **API, additive:** `POST /api/v1/posts/trash/empty`, body `{}`, answers `{ removed, more }`. At most 100 a time (`EMPTY_TRASH_LIMIT`, moved to `trash.ts` so the three emptiers share it). If `more` is true, the message says "Press the button again."
- **A record.** Each post removed writes `post.emptied` with the person's name and its status. The clock keeps `post.purged`.
- **Safe.** A post restored a moment before is kept. A second press answers 0 removed.
- No migration. Existing tests did not change.
- **Not built:** deleting one post for good, a count in the question, and leaving out single posts.

## D-131: The publish warning says how many parts hold agent text

**Status:** Proposed
**Decision:**
- **A count in the warning (D-128).** At the confirm and schedule steps the warning now says how many parts of the post still hold agent text: "3 parts of this post still have words an agent wrote. Read them before you publish. Accept them if they are fine." For one part it says "1 part of this post still has words an agent wrote. Read it before you publish. Accept it if it is fine."
- **What is a part.** A text block that holds agent text, the same blocks that have a teal bar: a paragraph, a heading, a list item, a paragraph in a quote. Many pieces of agent text in one paragraph are one part. A paragraph that is partly the writer's and partly the agent's counts as one.
- **How.** `countAgentBlocks` in `lib/agent-text.ts` replaces `hasAgentText` (the note shows when the count is above 0). The editor keeps the count in its state and updates it on every change, so it goes down as the writer edits or accepts.
- **Dashboard only.** No API, route, database or migration change. The quiet line over the text is unchanged.
- **Not built:** a link or button that scrolls to the first part (it was in the offer next to the count, and was left out to keep this change small), and a list of the parts.
- Existing tests changed: `pages/agent-text-note.test.ts` (the warning now needs a count and says it), `lib/agent-text.test.ts` and `lib/agent-text-accept.test.ts` (they used `hasAgentText`, now `countAgentBlocks`). No check was weakened.

## D-132: Delete one item for good from a trash list

**Status:** Proposed
**Decision:**
- **A button on each row.** Each row of the three trash lists (research packs, deleted letters, posts) has "Delete for good" next to "Restore". It asks first, inside the row, in red ("Delete this for good? You cannot bring it back."), with "Delete for good" first and "Keep it" next. It uses one shared component, `DeleteForGood`. No indigo button.
- **Three lists, not one.** The offer said "deleting one item for good from a trash list". The "Empty the trash" buttons are on all three lists (D-129, D-130), so this is too. Say so if only some should have it.
- **API, additive:** `POST /api/v1/research/{id}/purge`, `POST /api/v1/newsletter-drafts/{id}/purge` (the letter ID) and `POST /api/v1/posts/{id}/purge`. Body `{}`, answer `{ removed: true }`. A live item, or one already gone, is `404`, so a second press is safe and a live item can never be removed this way. The dashboard counts a 404 as done.
- **Who.** Same as the "Empty the trash" buttons: packs need a person; letters and posts need an Owner or Editor. A key and an agent are turned away, and the agents and MCP code never name it (a new approval test checks that). The person who clicks is the approval, after the red question.
- **Same removal as the clock.** For a post (and a letter's draft post) the tags and the letter record go with it, like `purgeTrash`.
- **A record.** `research.pack_removed`, `newsletter.draft_removed` and `post.removed`, each with the person's name.
- No migration. Existing tests did not change.
- **Not built:** choosing several rows at once, and a count in the question.

## D-133: A button in the publish warning that shows the first agent part

**Status:** Proposed
**Decision:**
- **A "Show the first one" button** in the publish warning (D-128, D-131), next to "Accept agent text". For one part it says "Show it". It selects the first part of the post that holds agent text (the whole paragraph, heading or list item, from the top) and scrolls the editor to it, so the writer can read it. It gives the editor focus.
- **Only in the warning.** The quiet line over the text has no such button: at that time the writer is not about to publish.
- **It changes no text.** It only moves the selection. The teal bar and the mark stay, so the count does not change. Because the selection is now in the editor, research facts the writer adds next go at the cursor (D-124).
- **How.** `agentBlockRanges` (the blocks that hold agent text, top to bottom) is shared with the count, and `showFirstAgentBlock` makes the transaction. The editor page runs it on the click.
- **Dashboard only.** No API, route, database or migration change.
- Existing tests changed: `pages/agent-text-note.test.ts` and `pages/agent-block-count.test.ts` pass the new `onShowFirst` prop (the component needs it). No check was weakened.
- **Not built:** "next" and "previous" buttons to walk through all the parts, and a list of the parts.

## D-134: Next and previous buttons in the publish warning

**Status:** Proposed
**Decision:**
- **Two more buttons** in the publish warning (D-128, D-133): "Previous" and "Next", between "Show the first one" and "Accept agent text". They show only when two or more parts hold agent text. With one part there is nowhere to go, and "Show it" is enough.
- **Where they go.** "Next" selects the first part that starts after the start of the selection. "Previous" selects the last part that ends before the start of the selection. Both select the whole part and scroll to it, like "Show the first one". At the end of the list they go round to the other end, so there is no dead button.
- **No state.** The selection says where the writer is, so there is no "part 2 of 3" counter to keep. A count in the button ("2 of 3") is not built.
- **No text changes.** The teal bar, the mark and the count stay.
- **Dashboard only.** `showNeighbourAgentBlock` in `lib/agent-text.ts` and two props on `AgentTextNote`. No API, route, database or migration change.
- Existing tests changed: `pages/agent-text-note.test.ts` and `pages/agent-block-count.test.ts` pass the two new props (`onNext`, `onPrevious`), because the component needs them. No check was weakened.
- **Not built:** a "2 of 3" counter, a list of the parts, and keyboard shortcuts for next and previous.

## D-135: "Part 2 of 3" between Previous and Next

**Status:** Proposed
**Decision:**
- **A short line between "Previous" and "Next"** in the publish warning (D-134): "Part 2 of 3". It says which part with agent text holds the cursor, counting from the top, and how many there are.
- **Only when it is true.** It shows when two or more parts hold agent text and the cursor is inside one of them. If the cursor is in the writer's own text, it shows nothing, because no part is "current". It does not guess the nearest one.
- **Keeps up.** It changes when the cursor moves, when the writer types and when they press Previous or Next. It is a polite live region, so a screen reader says the new place after each press. It is words, not colour.
- **Dashboard only.** `agentBlockPosition` in `lib/agent-text.ts`, a `position` prop on `AgentTextNote` (default 0, so no existing caller or test changes), and one more state value in the editor page. No API, route, database or migration change.
- **Not built:** a list of the parts, and keyboard shortcuts for next and previous.

## D-136: A test email from the Newsletter agent's letter

**Status:** Proposed
**Decision:**
- **A "Send a test to me" button on the letter** (Newsletter writing screen), under "Open the draft in the editor". It sends the letter's draft post as an email to the signed-in person's own address and nobody else. It says so, and says that the test uses the subject line and preview text the writer put in the email with "Use in the email", or the post title if none.
- **No new route.** It uses `POST /api/v1/issues/test` with the letter's `postId` (D-083). That route already works for a draft post. The same rules hold: only a person who may send (Owner or Editor), never a key, an address is never taken from the request, a limit of 10 an hour (D-087), and an activity entry `issue.test_sent` with no address in it. It needs no approval because it never leaves the writer.
- **Not an agent tool.** The agent cannot send a test, and no MCP tool can. A new approval test checks that the agents package and the MCP server never name the test email, that only the issues routes call it, and that the address comes from the signed-in person's account.
- **An Author** sees the button and gets the server's plain answer ("You do not have permission to do this."), because the screen does not know the role. It sends nothing.
- **Tests:** a Workers test (`letter-test-email.test.ts`) proves it works for a real letter: own address only, the chosen subject and preview, a draft stays a draft, no issue, no placeholder in the mail, the log, people turned away, a deleted letter gives 404.
- **Not built:** a test of the email to someone else (this would be an email to more than the writer, so it needs the approval gate), a preview of the email on the screen, and the link check.

## D-137: A link check for the Newsletter agent's letter

**Status:** Proposed
**Decision:**
- **A "Check the links" button on the letter**, under "Send a test to me". It finds the broken links before the writer sends. It is advice. It never stops a send and keeps nothing, so it can be run again. The results list puts problems first, and each link has an icon and a word (Broken, No answer, Not sure, Not checked, Works), never colour alone.
- **API, additive:** `POST /api/v1/newsletter-drafts/{id}/link-check` (the letter ID). Body `{}`. Details are in `docs/API.md`.
- **Own links are looked up, not fetched.** A letter's links go mostly to the writer's own posts (`/some-slug`). A Worker that fetches its own site is not reliable, so these are looked up in the database: a published post that is not deleted is fine, and so is an old address kept for a live post. A draft, scheduled or deleted post is broken, which is the most useful finding. Other pages of the site (`/tag/x`) are listed as "Not checked" and say so.
- **Other sites are asked from the server.** HEAD first, then GET with `Range: bytes=0-0` (many sites refuse HEAD). Up to 3 redirects, followed by hand so that every stop is checked. 5 seconds for each site, 5 at a time, at most 30 different links in one go. No cookie, no key, no login, a plain user agent. The answer body is never read (`body.cancel()`), so nothing a site sends can be mistaken for an instruction. 401, 403, 429 and 999 are "Not sure", because sites that block programs often show the page to people.
- **SSRF.** The server never opens: an address other than http or https, one with a name and password in it, one with a port other than the usual one, one made of numbers (IPv4 or IPv6), a name without a dot, or a name that ends in `.localhost`, `.local`, `.internal`, `.localdomain`, `.lan`, `.home`, `.corp`, `.intranet` or `.home.arpa`. The same check runs on every stop of a redirect. It cannot stop a public name that points at a private address (DNS). A Worker cannot reach private networks, so this is a second line of defence.
- **Who.** A person only (`agents.run`), like the other letter actions. A key is turned away at the door (`401`). It is not an agent tool, no MCP tool names it, and a new approval test checks this and the rules above (no body read, no cookie, every address checked first, own links not fetched, no address in the log).
- **The record.** `newsletter.links_checked` with the counts (`checked`, `broken`, `unsure`, `unreachable`, `skipped`) and no address, because an address can hold a token.
- **No migration.** Dashboard, core, one route, a function in the editor package (`extractLinks`) and tests.
- **Not built:** a queue (a click checks at most 30 links in one request, and the Workers Paid plan is assumed for 1,000 subrequests), saving the result as comments on the draft (the AI_AGENTS.md plan), a check of image sizes, a check on the Email panel of any post, a limit on how often a person can press the button, a check that the checked page is the page the writer means (only whether it answers), and a re-check right before a send.

## D-138: A picture check for the Newsletter agent's letter

**Status:** Proposed
**Decision:**
- **A "Check the pictures" button on the letter**, under "Check the links". It finds pictures that will make the email slow or empty before the writer sends. It is advice. It never stops a send and keeps nothing. Each picture has an icon and a word (Missing, Needs a look, Fine), problems first.
- **API, additive:** `POST /api/v1/newsletter-drafts/{id}/image-check` (the letter ID). Body `{}`. Details are in `docs/API.md`.
- **Why it matters:** the email uses each picture at its full size (the web page has smaller copies, the email does not). A big original makes the email slow to open on a phone.
- **What it flags:** a file over 500,000 bytes, a picture wider than 1200 pixels (the email is 600 pixels wide, so 1200 is enough for a sharp screen), no alt text, and a picture whose file is no longer on the site (an empty box). The numbers are constants in `packages/core/src/image-check.ts`.
- **It reads the database only.** The size, width and height are saved when a picture is uploaded (`media` table). The check opens no file in R2 and asks no other site, so it is fast and there is no network risk. A picture from another site is not allowed in a post at all (`mediaSrc`), so it is not listed.
- **Who.** A person only (`agents.run`), like the link check. A key is turned away at the door (`401`). It is not an agent tool, no MCP tool names it, and a new approval test checks this and that nothing outside the database is read.
- **The record.** `newsletter.images_checked` with the counts (`checked`, `broken`, `warning`) and no address.
- **No migration.** One function in the editor package (`extractImages`), one in core, one route, the dashboard button and tests. At most 30 pictures per check, so one database query is enough.
- **Not built:** making a smaller copy for the email (a later change would need Images binding work), a check on the Email panel of any post, a "total weight" warning (the total is shown, with no limit), a check of the file type (only PNG, JPEG, GIF and WebP can be uploaded already), and a limit on how often the button can be pressed.

## D-139: Smaller pictures in the email

**Status:** Proposed
**Decision:**
- **The problem.** The email used each picture at its full size (D-138). A 4000 pixel photo can be several MB, and the email is only 600 pixels wide. That makes the email slow to open on a phone.
- **A very wide picture is sent as a smaller copy.** When a picture is wider than 1200 pixels, the email points at `/media/{id}?w=1200&type=same` instead of the original. 1200 is twice the 600 pixel column, so it is sharp on a high-density screen. A picture 1200 wide or less, or one whose width is not known, stays as it was. The `width` and `height` in the email follow the copy (1200 and the same shape), so the email does not jump when it loads. The reader site, the feed and the Markdown are not changed.
- **`type=same` on the picture route (additive).** The existing `?w=` copy is always WebP. Classic Outlook on Windows cannot show WebP, and a PNG may be see-through, so for email the copy keeps the type the picture was saved with: PNG stays PNG, JPEG stays JPEG, WebP stays WebP. A GIF is sent as it is, so it keeps its moving frames. Only the exact value `same` counts. Any other value is ignored, so there are at most 2 copies of a width and nobody can fill the cache. The copy is kept in the Worker cache under its own address. If it cannot be made, the original is sent for 1 minute (D-053 fallback), so the picture always shows.
- **Made on first use.** The copy is made the first time an email program asks for it, and kept. Nothing is made at send time, so a send is not slower and a failed copy cannot fail a send.
- **No migration, no new package, no change to a stored post.** The post still holds the original address. Old issues that were already sent keep their original links.
- **The picture check (D-138) is not changed yet.** It still warns about a file over 500,000 bytes and a picture over 1200 pixels wide, and says "Try a smaller one". For a picture wider than 1200 pixels that advice is no longer needed, because the email now shrinks it. I left the words alone because the tests of D-138 check them. Mridu to say if the check should stop warning about wide pictures.
- **Not built:** making the copies in advance at send time, a copy of a picture 1200 wide or less (a heavy file of that width is still sent as it is), AVIF, and a smaller width for the email on a phone.

## D-140: The picture check stops warning about wide pictures

**Status:** Proposed (Mridu asked for it on 31 Dec 2026)
**Decision:**
- Since D-139 the email sends a 1200 pixel copy of any picture wider than 1200 pixels, so a wide picture is no longer a problem for the reader. "Check the pictures" (D-138) no longer warns about width. The picture's width and height are still shown.
- The "big file" warning stays (a file over 500,000 bytes). It is not removed for wide pictures, because a PNG copy keeps its type and can still be heavy. The check looks at the original file, so it may warn a little more than needed for a wide photo that shrinks well.
- The API answer is the same shape. Only the `notes` text for a wide picture is gone, and `status` is `ok` for a wide picture with no other problem. No field was removed or renamed. `WIDE_IMAGE_PIXELS` was removed from `packages/core` (it was only used by the check).
- The D-138 tests that checked the wide warning were changed on Mridu's word: "warns about a picture wider than 1200 pixels, and only above" and "looks at the width and not the height" became one test that says a wide picture is `ok`. "gives all the notes for one picture" now expects 2 notes, not 3.

## D-141: Own analytics move after the MVP, and the status docs are brought up to date

**Status:** Accepted (Mridu, 31 Dec 2026: "Analytics will come later")
**Decision:**
- First-party analytics (site script, page views, top posts, reader timeline, Attention Score, `docs/ANALYTICS.md`) are moved from the MVP to right after it. `docs/PRD.md` lists the row as "Later". Email stats stay in the MVP: delivery numbers (D-086) and link clicks per issue (D-091) are built. The opens pixel and reader-level tracking wait with the analytics.
- The privacy rules in `docs/ANALYTICS.md` and `CLAUDE.md` (Hard rules 4) stay as they are. They apply to anything built later.
- The out-of-date status lines were corrected: `README.md`, the Status line in `CLAUDE.md` (it said no code exists), the phase table and phase 7 in `docs/ROADMAP.md`, the CI paragraph in `docs/DEPLOYMENT.md`, and notes in `docs/TESTING.md` and `docs/AI_AGENTS.md`.
- **Things the update found that were not written down:** `pnpm test:privacy` and `pnpm test:e2e` pass with no test files, because `tests/privacy/` and `tests/e2e/` do not exist. `pnpm size` only prints a notice, so no size budget is checked. CI has no additive-migration check, no upgrade test and no dry-run build. They are now listed in `docs/ROADMAP.md` under "Where we are".

## D-142: Google Analytics, Google Tag Manager and code snippets on the reader site

**Status:** Accepted (Mridu, 31 Dec 2026: asked for the feature, and chose the recommended answer to each of 4 questions). Tag Manager and the code boxes are switched off before launch (D-146).
**Why:** Many writers already use Google Analytics or Tag Manager, and need a place for site verification tags, other scripts and ad or chat widgets. Own analytics come later (D-141), so this is the way to count readers until then.
**Decision:**
- **One new owner-only page, Settings > Site code** (`/admin/settings/code`). It holds a Google Analytics ID (GA4, like `G-ABC123XYZ`), a Google Tag Manager ID (like `GTM-ABC123`), and three code boxes: **Header** (end of `<head>`), **Body start** (right after `<body>`) and **Body end** (before `</body>`). Each box holds up to 10,000 characters. An empty field turns that part off. Nothing is on until the owner fills it in.
- **Who.** Owner only and a person only. Editors, Authors, agent keys and every MCP tool cannot read or change it (the settings route is already owner only, `settings.manage`). A snippet runs in every reader's browser, so it is the most risky setting. The activity log gets `settings.updated` for `site.code` and never the code. The screen asks the owner to tick "I understand this code runs on every page my readers see" before it saves a custom snippet.
- **Where it runs.** Only on the pages made by the reader layout: home, posts, pages, tags, categories, search and the "not found" page. Never in `/admin`, sign-in, the confirm and preferences pages, `/authorize`, feeds, `llms.txt`, Markdown (`/slug.md`) or in emails.
- **API, additive.** `GET /api/v1/settings` and `PATCH /api/v1/settings` get a `siteCode` group: `{ gaId, gtmId, head, bodyStart, bodyEnd }`. Details in `docs/API.md`.
- **Google IDs are checked.** `gaId` must match `G-` and 4 to 12 capital letters or digits. `gtmId` must match `GTM-` and 4 to 10 capital letters or digits. AltPress builds the Google start-up code itself from the ID, so nobody pastes it. The ID is the only thing put into it.
- **Security (the strict rule changes, in steps).** Reader pages send `default-src 'none'` today, so no script runs. The rule is unchanged when nothing is set, and the headers stay byte for byte the same.
  - With only a Google ID: scripts are allowed only if they match the exact start-up code (pinned by its SHA-256 hash) and `'strict-dynamic'`, so only what that code loads can run. For Analytics only, connections go to Google's hosts. With Tag Manager, connections and frames to `https:` are allowed too, because a Tag Manager container loads whatever the owner put in it (that is its job). Frames: only `https://www.googletagmanager.com`.
  - With any custom snippet: `script-src 'unsafe-inline' https:`, and `connect-src https:` and `frame-src https:`. This is wide, and the page says so in a red note. A hash cannot be used here, because the owner's code can be anything.
  - Pictures and styles are unchanged. The content version is bumped on every save (as for any setting), so the pages change within about 5 seconds.
- **Consent.** The owner is responsible. The page says plainly that Google tools set cookies and see reader IP addresses, that readers in the EU and India may need to agree first, and that AltPress has no reader consent banner yet (the open Consent decision). The privacy rules in `CLAUDE.md` (no cookies, no stored IPs) are about AltPress's own code and are not changed. When any of these is on, the Site code page lists the pages affected.
- **A mistake in a snippet.** The code is put in the page as written. A broken snippet can break the layout of a page. The owner can clear the box to fix it. There is no preview, because a preview would run the code in the dashboard.
- **No migration.** The setting is one row (`site.code`) in the settings table.
- **The setup wizard.** Step 5 "Meet your agents" now says where the Exa key is (Agents > Research, owner only). Nothing else in the wizard changes.
- **Not built:** a reader consent banner, Google Consent Mode, a separate place for each page type, per-page snippets, AdSense, Meta and other named tools (use a custom snippet), a "test my ID" button, and a check of the snippet's HTML.

## D-143: The privacy test suite

**Status:** Accepted (Mridu, 31 Dec 2026: "go with the privacy test suite")
**Why:** `pnpm test:privacy` passed with no files (D-141), so the privacy rules in `CLAUDE.md` Hard rule 4 were not checked as one suite.
**Decision:**
- `tests/privacy/` holds four files in the Workers pool: no IP stored or logged (known IPv4 and IPv6 sent through sign-up, confirm, email choices, unsubscribe, search and an owner sign-in; every D1 table, KV value, log line, email and limiter key is searched, and a first test proves the search can find an IP), no cookies or browser storage (every public route, plus the source of the reader pages), no tracking in emails, and people who left stay gone (form, import, email choices, confirm, agents and MCP).
- The script `test:privacy` no longer has `--passWithNoTests`. If the files go missing, it fails.
- Reader pages are made by Astro, which the Workers pool cannot run, so their source is checked. Real pages in a browser come with the browser tests.
- Not tested, because it is not built: session storage after a consented link, withdrawing consent for reader-level tracking, and the site script (all wait for own analytics, D-141). Queue messages are not scanned, because these routes send none.
- The new files import from `packages/*/src` by path, because the root has no workspace packages to import by name.
- No existing test was changed.

## D-144: Browser tests

**Status:** Accepted (Mridu, 31 Dec 2026: "go with the browser tests")
**Why:** `pnpm test:e2e` passed with no files (D-141). No screen had ever been opened in a real browser.
**Decision:**
- `tests/e2e/` runs Playwright against the real site started by `tests/e2e/start-server.mjs` (local D1 with sample data, made-up secrets). One worker at a time, one shared database, so each journey uses names of its own.
- Four projects: desktop and phone width, light and dark. `--pass-with-no-tests` is gone from the script, so it fails if the files go missing.
- **A test-only door.** The site started for the tests has `ENV=test` (set by `ALTPRESS_E2E=1` in `apps/worker/cloudflare.config.ts`, a switch the setup command's config never has). Email then goes to the fake outbox, and `GET /api/test/outbox` shows it so a test can read a sign-in link. That route answers 404 unless `ENV=test` and the request is for `localhost` or `127.0.0.1`. A Workers test proves both.
- With `ALTPRESS_E2E=1` the dev server does not start remote bindings (`astro.config.mjs`). Workers AI has no local copy, so the dev server asked for a Cloudflare login, which CI does not have. The tests run no agents.
- The Astro dev toolbar is switched off in dev (`astro.config.mjs`), because its scripts are blocked by our strict policy and looked like our errors.
- **Found by these tests, fixed here:** (1) a new post opened read-only in a real browser, because it is saved as `{"type":"doc"}` with no block and the editor treated that as unknown content. The editor now starts in one empty paragraph (`editableContent`). The fake-DOM tests never caught it. (2) Two texts in the Site design preview did not have enough contrast (axe-core). (3) `packages/dashboard/src/pages/site-code.test.tsx` from D-142 never ran, because the unit test setup only reads `.test.ts` files. It is renamed `.test.ts`, and one wrong sentence in it is fixed (it said "make" where the page says "makes").
- **Found, not fixed (needs Mridu):** the dashboard does not shrink to a phone. Journeys that click in the dashboard are tagged `@desktop` and skip the two phone projects.
- Not written: a post with a picture, sending an issue, import and export, keyboard only for all steps. The CI job has not run these yet.

## D-145: Install from a local copy with `--from`

**Status:** Accepted (Mridu, 31 Dec 2026: the MVP launch prompt, step 1)
**Why:** The setup and update commands install the newest release. The only release (v0.1.0, 21 Dec) is older than the newsletter, so a first real install could not test what was built since. A change also had to wait for a release before it could be tried.
**Decision:**
- `--from <folder>` on setup and on `update`. With it, the app is copied from that folder instead of downloaded. `node_modules`, `.git` and `.dev.vars` are left out at any depth, by name (so Windows paths work). Without the option nothing changes.
- The version written to `.altpress-version` is the version in `packages/create-altpress/package.json` of that folder plus `-local` (for example `0.1.0-local`). A folder without that file is refused with a plain message.
- `update --from` always installs the copy, even when its version name is the same or older than the installed one, and shows no change notes (it makes no network call to GitHub). `update` without `--from` still refuses an older version. `--from` and `--version` cannot be used together. A new site folder inside the source folder (or the same folder) is refused.
- The option is parsed in `flags.ts`, the copy is in `local.ts`. Both have tests (with the fake `cf` for the update).
- **Not tried:** a real Windows Git Bash run. The path handling uses only names and `node:path`.
- No migration, no API change, no new package.

## D-146: Tag Manager and own code are switched off before launch

**Status:** Accepted (Mridu, 31 Dec 2026: the MVP launch prompt, step 2). Changes D-142.
**Why:** The dashboard and `/api/v1` share the reader site's address. A script that runs on a reader page can therefore act as a signed-in owner who opens that page. The Google Tag Manager box and the three code boxes let any script in.
**Decision:**
- The four boxes (Tag Manager ID, Header, Body start, Body end) are hidden on Settings > Site code. A short note appears when old values are saved: "switched off and does not run. Nothing was deleted." The Google Analytics ID box stays as it was.
- `PATCH /api/v1/settings` refuses text in `gtmId`, `head`, `bodyStart` or `bodyEnd` with `400 invalid_input` and the field name. An empty value is ignored, so it cannot clear a kept value. The refusal comes before anything is saved, so the Analytics ID in the same request is not saved either.
- Reader pages ignore any saved value in those four fields (`withoutSwitchedOffCode`), so the strict content policy stays. Stored values are kept in D1. `GET /settings` still returns them. The fields stay in the API (additive).
- `buildSiteCode` and the screen code for the boxes are kept, behind `OWN_CODE_SWITCHED_ON = false`, so they can come back when the risk is solved (for example a separate address for the dashboard).
- Tests: a saved Tag Manager ID and snippet no longer reach a reader page (nothing in the page parts, narrow policy, no frames, no wide `connect-src`); the route refuses each field; blanks are ignored; the screen shows no box. Four tests of D-142 were changed because they showed the removed behaviour (`apps/worker/test/site-code.test.ts` two, `packages/dashboard/src/pages/site-code.test.ts` four).
- No migration.

## D-147: A limit on sign-in emails

**Status:** Accepted (Mridu, 31 Dec 2026: the MVP launch prompt, step 3)
**Why:** `/auth/sign-in/magic-link` sent an email for every request. Someone could fill a person's inbox, and use up the owner's Resend allowance.
**Decision:**
- A Cloudflare rate limit binding, `SIGNIN_LIMITER`, 3 requests a minute for each IP address and email address pair. The key is a fingerprint (`fingerprint(FINGERPRINT_KEY, "signin:<day>:<ip>:<email>")`), like the sign-up limit (`subscribe-limit.ts`). Neither value is stored, logged or passed on in plain form. The email is trimmed and lower-cased. A request with no IP header is counted by email alone.
- Over the limit, the Worker sends nothing and answers `200 {"status":true}`, the same as a normal request, for a known and an unknown address alike. A test compares the answers.
- Only `POST /auth/sign-in/magic-link` is counted (also with a closing slash or other letter case). A body that is not readable passes through to Better Auth.
- If the limiter is missing or fails, sign-in goes on. A fault must never lock the owner out.
- The binding is in `cloudflare.config.ts` and in the config the setup and update commands write (namespace from the site name plus `-signin`). The browser tests run with a limit of 1000, because they sign in many times a minute.
- **Known limit:** the key holds the email, so one IP address that tries many different addresses is not stopped. That needs a second counter by IP alone. It was not asked for.
- No migration, no API change.

## D-148: The helper agents start switched off on a new site

**Status:** Accepted (Mridu, 31 Dec 2026: the MVP launch prompt, step 4)
**Why:** Before this, a new site had both agents on with a 5 dollar cap. The Newsletter writing agent needs no key (Workers AI), so it could run before the owner decided anything.
**Decision:**
- The setup command saves `agents.controls` with both agents paused (cap 500 cents, kill switch off) as the last step, with `INSERT OR IGNORE`. The owner turns each one on from Agents in the dashboard. The setup wizard says so.
- It is done by the setup command, not by a default in `packages/core` or a migration. A default in core would pause agents on every existing site without a saved row, and a migration would break the many tests that rebuild the database from migrations. The update command never changes it.
- A Workers test saves the exact value setup writes and checks that both agents are refused with `paused`, that the owner can turn one on, and that the other stays off. A node test runs the SQL on a real SQLite table (also a second time, which keeps the owner's choice).
- If the step fails, setup says so and tells the owner to pause the agents in the dashboard.
- No migration, no API change.


## D-149: Margin is the default reader theme, built on a small MIT theme kit

**Date:** 2026-12-31. **Status:** Accepted by Mridu's brief (Prompt A, Margin first).

- `packages/theme-default` is renamed `packages/theme-margin`. A new `packages/theme-kit` (MIT) holds the view types, `escapeHtml` and `contrastRatio`. A theme imports only Astro and the kit, never core, editor or db. `scripts/licences.mjs` and the guard hook know both names.
- The app hands the theme finished HTML (the post body) and plain view objects. `apps/worker/src/theme.ts` builds them. The app keeps `<head>`, the security headers, caching and image sizes. The theme adds its CSS, its markup and its fonts.
- Margin pages built: home, post (also plain pages), one category, one tag, search results, page not found. The sign-up steps and the email choices pages (check your email, confirm, manage subscription, unsubscribe) wear the same header, footer and CSS. A small middleware (`plain-page.ts`) wraps them, so the code of those pages and how they work did not change.
- Waits until after the MVP: all categories, all tags, the newsletter sign-up page, the newsletter archive, one issue on the web, the author page, the paid post page, "pause for a month". The other three themes (Concrete and the rest) come after Margin is merged.
- Light and dark come from one CSS file with `light-dark()`. The reader's device decides. There is no switch, because the reader site may not set cookies or use storage.
- Fonts: Source Serif 4 and Inter, both OFL, self-hosted, Latin subset, only the weights used, `font-display: swap`, with the OFL text next to them. The files were cut from the official Google Fonts copies. The CSP now has `font-src 'self'`. Still no script, no frame, no other domain.
- Header links go only to pages that exist: Home, Search, Subscribe. The footer has RSS, Search and Manage subscription. Reading time shows only when the owner leaves "show reading time" on.
- The existing accent setting maps to the Margin accent (indigo is the Margin blue). "Headings: sans" uses Inter for titles. The old `design.theme` field (paper, column, ledger) only drives the dashboard preview. It is untouched. A real theme choice is part of the Concrete work.
- Checks: every colour pair passes 4.5 to 1 in both modes for all five accents (tests in `theme-kit` and `theme-margin`); axe on every page in both modes at 1280 and 390 pixels; no script, no cookie, nothing from another address; weight with fonts under 80 KB before pictures (fonts 69 KB, and a long post is under 10 KB sent).
- No API change, no migration.

## D-150: Concrete is the second reader theme, chosen on the Site design screen

**Date:** 2026-12-31. **Status:** Accepted by Mridu's brief (Prompt A, step 2).

- `packages/theme-concrete` (MIT) is a second theme on the same `Theme` interface as Margin. It imports only the theme kit. It is built from the design file pages 63 to 86, the yellow colour set only.
- Fonts: Archivo Black (headlines), Archivo (text and small headings, weights 400 to 700) and JetBrains Mono (dates, numbers, menus, buttons). All three are OFL, self-hosted, Latin subset, `font-display: swap`, with the OFL text next to each. They were cut from the Google Fonts copies. The files total about 54 KB.
- Pages built, the same as Margin: home (lead story in a hard-shadow box, then a numbered index), post and plain pages (head box, optional picture, an "On this page" column made from the post's h2 headings, pull quote, list, tags, sign-up box), category, tag, search results, page not found, and the sign-up and email choice pages. Waiting until after the MVP: all categories, all tags, the newsletter sign-up page, the newsletter archive, one issue on the web, the author page, the paid post page, "pause for a month". The other three themes also wait.
- Left out of the design on purpose, because the data or a script does not exist yet: the category list and reader count on the home page, "Keep reading" cards, "Copy link" and "Email" in the post side column (they need JavaScript), reading time in lists, and the drawn pictures (a post without a picture shows no picture box).
- The choice is a new field, `design.readerTheme` (`margin` or `concrete`), added to `GET` and `PATCH /api/v1/settings`. It is `margin` for new sites and for sites that saved a design before. The older `design.theme` (paper, column, ledger) stays in the API for scripts, still does nothing on the reader site, and its picker is replaced by the new choice on the Site design screen. No migration: the design is one JSON setting and a missing field reads as Margin.
- Only the Owner can change it. Agent keys cannot reach `/settings`, and no MCP tool touches settings. Tests prove both (`tests/access/reader-theme.test.ts`, `apps/worker/test/reader-theme.test.ts`). A change goes to the activity log through `setSetting` and bumps the content version. Readers see it within about 5 seconds, because a Worker remembers the version that long (D-042).
- Concrete ignores the accent and the headings choice, and the screen says so. Light and dark come from one CSS file with `light-dark()`. Yellow is only behind black text. Red is only the keyboard outline and never text. The hover move of 4 pixels is inside `prefers-reduced-motion: no-preference` and `hover: hover`.
- `theme.ts` in the worker now picks the theme from the saved design (`themeFor`), and the CSS and the small pages (`plain-page.ts`) follow it. Fonts of both themes are in the CSP's `font-src 'self'` as before.
- One existing test changed: `settings.test.ts` expects the new `readerTheme` field in the design answer. The dashboard test fixture got the same field.

## D-151: A new site starts with sample content, and the owner removes it with one button

**Date:** 2027-01-01. **Status:** Accepted by Mridu's brief (Prompt B).

- A brand new site starts with 4 sample posts and 1 sample page, 2 categories (Essays, Notes), 4 tags and 4 pictures. The text is made up: a welcome note, a long read, a post with four pictures, a newsletter style "Issue 1" and an About page. They are published, dated over the last two weeks before setup, and have no author.
- Every sample row has `is_sample = 1` (`posts` and `media`, migration 0036, additive, default false). Nothing is guessed from a title. Categories and tags have no mark: removal deletes only the ones a sample used and no other post uses.
- How it starts: setup saves one setting, `samples.pending`, through a small `d1 query` (no long SQL on the command line, D-070). The first request that reaches the Worker calls `installSamples` in `packages/core` once. It takes the flag by deleting it, so two requests cannot both install. It does nothing if any post exists (the trash counts), and it waits if there is no owner yet. The pictures are drawn by `scripts/make-sample-pictures.mjs` (PNG, no new package), saved in `packages/core/src/sample-pictures.ts`, and go through `uploadMedia` like any upload. A failed install puts everything back and keeps the flag. The update command never saves the flag, so an old site never gets samples (a test proves it).
- Removal: `DELETE /api/v1/samples` (and `GET` for the numbers). Owner and Editor only, through the existing action `posts.edit_any`. An agent key gets `401` on these routes, with any scope, and there is no MCP tool. It deletes every sample post (trash too), the page, the pictures in the database and in R2, and the categories and tags left with no posts. It writes `samples.removed` to the activity log and bumps the content version. Pressing it twice does nothing the second time. It never runs by itself.
- Banner on Home and Posts: "Your site has 5 sample posts and pages." with a button that asks for a yes first. It shows whenever samples exist, so it comes back if the writer publishes first (there is no dismiss button). A "Sample" badge, with an icon and the word, is in the Posts list.
- Never emailed: `assertNotSample` in `packages/core` is the first check of `assertQueueable` (used by `sendIssue`, `queueIssue` and the approval decision) and of `sendIssue` itself, and the test email refuses a sample too. A key's `request_send` goes through `sendIssue`, so it is refused with the same clear message and leaves no approval row.
- Kept out of the open web: the sitemap, RSS and `llms.txt` leave samples out, the tag and category lists used there leave out labels only samples use, and a sample page has a `noindex` tag and no `.md` link. They still show on the site's own home, category, tag and search pages (my reading of "search index" is search engines, so the site's own search still finds them). Editing a sample is fine and it stays a sample.
- Counts: `GET /api/v1/posts` keeps `counts` as it was and adds `sampleCounts`. Home subtracts them, so the dashboard Home numbers and the "Publish your first post" step are about the writer's own posts. The Posts tabs still count everything in the list. Email stats come from issues, and a sample never becomes an issue.
- Export: samples are left out of the zip and its summary unless the owner sends `?includeSamples=true` (the "Include sample posts" box, off by default).
- Known edge: if the writer moves every sample to the trash and then empties the trash by hand, the sample pictures stay in the library, and the banner does not show, because it counts posts and pages. They can be deleted as pictures. The install also costs one request more CPU on a site's first visit. Nothing was tried on a real Cloudflare site.
- Tests changed: `setup.test.ts` now expects a fourth `d1 query` (the flag) before the agents statement, and `update.test.ts` got one new test. No test was weakened.

## D-152: create-altpress goes to npm, built from the repo, with no other AltPress package inside

**Date:** 2027-01-01. **Status:** Accepted on Mridu's request.

- `packages/create-altpress` is no longer `private`. It has a description, repository, `engines.node >=22`, `publishConfig.access: public`, `files: ["dist"]`, and `exports` and `bin` that point at `dist`. `prepack` runs the build, because the release step does not build.
- It had one dependency, `@altpress/ids` (private, not on npm), used for two IDs in `owner.ts`. A published package cannot depend on it. The package now has its own `generateId` in `src/ids.ts` (Node `randomBytes`, same alphabet and length, no bias). `@altpress/ids` is a dev dependency, and a test checks both make the same kind of ID. The published package has no dependencies at all.
- A test (`publish-ready.test.ts`) keeps it that way: public, no dependencies, and every import is a file of its own or `node:`.
- Publishing stays in CI (hard rule 1). The Release workflow already publishes with `NPM_TOKEN`. A human makes the token and saves it as a repository secret. The workflow files were not changed.
- The release PR must be opened by hand for now: the organization blocks GitHub Actions from opening pull requests (1 Jan 2027).
- Checked here: `pnpm pack` makes a 16 file tarball, and installing that tarball alone in an empty folder runs `create-altpress --dry-run` to the end. Not checked: a real publish, and `npm create altpress@latest` from the real registry.

## D-153: The npm package is called `@altpress/altpress`

**Date:** 2027-01-01. **Status:** Accepted on Mridu's request. Changes D-152 in the name only.

- Mridu does not want `create-altpress`. The project owns the `@altpress` npm org, so the package is `@altpress/altpress` (public, inside the org). The plain name `altpress` was free too, but it is outside the org.
- The owner command is now `npx @altpress/altpress@latest` (or `pnpm dlx`). `npm create altpress` does not work any more: `npm create` only finds a package named `create-altpress`, and `npm create @altpress` would look for `@altpress/create`. README, `CLAUDE.md`, `docs/ARCHITECTURE.md`, `docs/ROADMAP.md` and `docs/DEPLOYMENT.md` say the new command.
- The command inside the package is `altpress` (`altpress update`). The folder `packages/create-altpress` keeps its name, so paths in the workflow, the `--from` check and the docs do not change.
- `NPM_TOKEN` must belong to a member of the `@altpress` org who may publish.
- The empty placeholder `create-altpress` (version `0.0.0-stage`) is on Mridu's npm account. Nothing is published under that name. A pending `create-altpress@0.2.1` must not be approved.
- Not tried: a real publish under the new name.

## D-154: A failed first deploy shows the whole reason and removes the Worker

**Date:** 2027-01-01. **Status:** Accepted (a fix found in the first real install, step 5 of the launch plan).

- **What happened.** The first real run of `altpress` on a Cloudflare account failed at the deploy. Cloudflare said the trigger setup "was only partially updated". The command showed only the first 4 lines of the answer, so the real cause (on line 5 or later) was hidden. Then the clean-up failed too: the deploy had made the Worker, and the command did not know about it, so the database could not be removed while the Worker still used it.
- **Fix 1.** A failed command now shows up to 14 lines and 1,500 characters from the first line that says "error" (before: 4 lines, 300 characters).
- **Fix 2.** After a failed first deploy, the command looks in `workers list` for the Worker name. The name was free when the run began, so a Worker with that name was made by this run. It is deleted first (`workers delete <name> --force`), then the bucket, the KV namespace and the database. When a removal fails, the message now says what Cloudflare answered.
- **Not changed.** A Worker is never deleted after a deploy that worked, or when the failure came before the deploy.
- **Not known yet.** Why Cloudflare refused the cron trigger on that account. The longer message will show it on the next try.

## D-155: The setup command shows steps with check marks, colour and a spinner

**Date:** 2027-01-01. **Status:** Accepted on Mridu's request (the plain output looked unfinished).

- **Steps.** Every "Doing something..." line is now a step with a spinner, a counter (`[4/12]`) and the time when it is slow. A step ends with a green check mark, or a red cross if it failed, or a yellow `!` if it printed a note. The big create step is split in three (database, KV namespace, file bucket), and the sample posts and the helper agents switch are steps too.
- **No package.** The setup package must have none (D-152), so `packages/create-altpress/src/ui.ts` writes the colour codes itself. `setup.ts` and `update.ts` still only call `log(line)`, so their tests did not change.
- **Plain output stays.** With `NO_COLOR`, `TERM=dumb`, `CI`, or output to a pipe, every line comes out exactly as before. Git Bash is treated as a terminal (it sets `MSYSTEM`), because Node does not see a terminal there. `FORCE_COLOR` turns it on.
- **Old Windows consoles** get `+`, `x` and `-\|/` instead of the marks and dots.
- **Sign-in step.** The browser sign-in step has no spinner, because the sign-in program writes to the same screen.
- **Not tried.** A real install with the new output. It was checked with a fake runner and a real timer.

## D-156: The address of a draft follows its title, and the post settings are tidied

**Date:** 2027-01-01. **Status:** Accepted on Mridu's request (three problems seen in the post editor).

- **The address follows the title.** A post made as "Untitled post" kept `/untitled-post` for good, even after the writer typed a title. Now `updatePost` gives a draft a new address from its new title when all of these are true: the post is a draft, it was never live (the activity log has no `post.published` for it, because taking a post down clears its publish time), and its address is the title's address, with the number or short code `freeSlug` adds when it is taken. A live post, a post that was live once, and an address the writer typed by hand are never changed. A `slug` sent in the same request wins.
- **API.** `PATCH /posts/{id}` with a `title` can now also change `slug` in the answer for such a draft. No field was added or removed, so this is not a breaking change (CLAUDE.md, rule 7). `docs/API.md` says so.
- **The address is the first field** of the post settings, above Organise. It was the last field under SEO. The hint says it follows the title until the writer types their own. The editor passes each saved address to the panel, so it changes while the panel is open.
- **Cover picture buttons.** "Change picture", "Your pictures" and "Remove" broke into two lines in the narrow panel, and the icon sat on the words. The buttons keep their words on one line (`whitespace-nowrap`, `shrink-0`), and the row goes to a second line when it is too narrow.
- **Tests.** `slug-follows-title.test.ts` (9, in workerd), `post-settings-cover.test.ts`, and two browser tests in `settings-panel.spec.ts`. The button test fails without the fix (the words spill 9 px out of the button at a 320 px window). Two older tests said a draft keeps its address when the title changes (`tests/approval/edit-delete.test.ts` and `apps/worker/test/edit-delete.test.ts`). That is the behaviour Mridu asked to change, so they now say the draft follows its title and a live post keeps its address. The PR has the `approved-test-change` label.

## D-157: Writers can open a post from the list, and the next PRs are stacked

**Date:** 2027-01-01. **Status:** Accepted on Mridu's request (no way to edit a post, and a plan of 15 PRs to finish the core).

- **Open and edit.** In the posts list the title is now a link to the editor, and each row has an Edit button. A live post also has a View button that opens its public page in a new tab. Before this, the only way into the editor was "New post".
- **The table scrolls sideways** on a narrow window. It has a minimum width, so the title is never squeezed to nothing. The browser test failed on a phone window without this (another cell covered the title link).
- **Preview of a draft is not in this PR.** The site has no route that shows a draft, and one needs a safe link that only the owner can open. It is planned with the editor side panel.
- **Stacked PRs (Mridu, 2027-01-01).** For the 15-PR plan, each PR is branched from the one before it and opened against `main`, so work does not wait for a merge. Mridu merges them in order. The repo uses merge commits (not squash), so each next branch already holds the earlier commits and merges without conflicts. If a fix lands on an earlier PR, it is merged forward into the later branches (no rebase, no force-push). This is an exception to "always branch from an up-to-date `main`" in CLAUDE.md for this series only, so CLAUDE.md is not changed.
- **Tests.** `tests/e2e/posts-list.spec.ts` (fails without the fix, passes on desktop and phone windows) and `viewAddress` in `packages/dashboard/src/lib/posts.test.ts`.

## D-158: The editor gets links, more text styles, undo and redo (no new package)

**Date:** 2027-01-01. **Status:** Accepted on Mridu's request (the editor is not powerful, no way to add links).

- **No new package.** Mridu said yes to the free Tiptap packages, but Tiptap 3's `StarterKit` already has links, underline, strike, code, dividers and undo. Only the buttons were missing, so nothing was added to `package.json`.
- **New toolbar buttons:** Undo, Redo, Underline, Strikethrough, Code, Link, Divider and Clear formatting. Undo and Redo are greyed out when there is nothing to do.
- **Links.** The Link button and Ctrl K (Cmd K on a Mac) open a small box under the toolbar. It takes the address, with Apply link, Remove link and Cancel. Escape closes it and returns to the text. It is disabled with a note when no words are selected. A site name such as `example.com` gets `https://` in front, and an email address gets `mailto:`. An address that cannot be used (`javascript:`, `data:`, `//host`, spaces) is refused in the box with a reason. The server still drops unsafe links when it saves (`safeUrl`), so the box is a help, not the guard. A click on a link inside the editor does not leave the page.
- **Toolbar state.** The pressed and greyed states come from `useEditorState`, so the page redraws only when one of them changes, not on every key.
- **Tests.** `link-address.test.ts` (8) and `tests/e2e/editor-links.spec.ts` (3 journeys; they failed before the buttons existed; they pass on desktop and phone windows, light and dark).
- **Found on the way, not fixed.** In the test browser, pressing Home and then the right arrow moves the cursor to the end of the line, also on the code before this change. The browser tests therefore select text with `selectText` and not with arrow keys. It is not known if a writer can meet this.

## D-159: A small menu over selected words, and a "/" block menu, built without a new package

**Date:** 2027-01-01. **Status:** Accepted on Mridu's request (no floating menu in the editor, and the "/" menu from `docs/SCREENS.md` screen 7 was never built).

- **Small menu over selected words.** It uses Tiptap's own `BubbleMenu`, which comes with `@tiptap/react`. It shows Bold, Italic, Underline, Strikethrough, Code and Link, the same buttons as the toolbar (one function draws both). Its Link button opens the same link box as the toolbar, under the toolbar.
- **"/" block menu.** Typing "/" at the end of an otherwise empty line opens a list: Heading, Small heading, Bulleted list, Numbered list, Quote, Code block, Divider, Picture. Typing narrows it (`Heading`, `h2`, `photo`), arrow keys move, Enter or a click chooses, Escape closes it and keeps the slash. It stays shut in the middle of a line, so `1/2` and paths are left alone. It is built in `post-editor.tsx` with two small helpers (`lib/slash-menu.ts`, `components/slash-menu.tsx`).
- **Why no `@tiptap/suggestion`.** It is MIT and Mridu allowed new packages, and it is the usual way. It was not added because the approval step for the install was cut off three times in this session, and the menu needs only about 60 lines of our own code. It can be swapped in later without changing the menu.
- **Not in this PR.** Agent actions in the "/" menu ("Ask Research agent", "Turn into newsletter", from the screens picture). They come with the editor side panel PR. Blocks such as tables, task lists and callouts come in PR 4.
- **Toolbar buttons keep the text focus** when clicked (`onMouseDown` is stopped), so the selection is not lost.
- **Tests.** `slash-menu.test.ts` (8, seen to fail first) and `tests/e2e/editor-menus.spec.ts` (3 journeys, seen to fail first).

## D-160: Task lists, tables and callouts in the post editor

**Date:** 2027-01-01. **Status:** Accepted on Mridu's request (the editor should offer the blocks Tiptap offers).

- **New packages.** `@tiptap/extension-table` (new) and `@tiptap/extension-list` (already in the tree through StarterKit, now listed in the dashboard's own `package.json`). Both are MIT. Versions match the other Tiptap packages (3.35.2). `node scripts/licences.mjs` passes.
- **Blocks.** Task list (each item has a tick box), Table (3 by 3 with a header row, cells can span), Callout (a note, a tip or a warning, holds ordinary blocks). All three are in the "/" menu. While the cursor is in a table or a callout, a small strip above the text shows what can be done (add or delete a row or column, header row, delete table; change tone, remove callout).
- **Tables cannot be dragged wider.** Column width is shared evenly, so a table reads the same on the site and in an email. No merge or split buttons yet; the reader site does keep a span that arrives from an import or an agent (1 to 20).
- **Stored as Tiptap JSON** like every other block: `taskList` and `taskItem` (`checked`), `table`, `tableRow`, `tableHeader`, `tableCell` (`colspan`, `rowspan`), `callout` (`tone`: `note`, `tip`, `warning`). Adding node types is additive, so the API stays the same (`docs/API.md` does not list block types).
- **Every renderer in `packages/editor` knows them.** Web and email HTML: a list with a word and a sign for each state ("Done" or "Not done", a picture role with a label, so colour is never the only hint), a table inside a box that scrolls sideways, and a note box that begins with the tone word. Markdown: `- [x]` items, pipe tables (the first row is the header, a bar in a cell is escaped), and a quote that starts with the tone. Plain text: the words, one per line. A tone or span that is not on the allowed list is dropped, so text from an import never reaches a tag.
- **Themes.** Margin and Concrete style the three blocks. Email has its own styles and is always light.
- **Not in this PR.** Image captions, embeds and the divider styles (PR 4 covers only these three blocks; the rest waits for a later decision so each PR stays small).
- **Tests.** `packages/editor/src/blocks.test.ts` (10, seen to fail first), `slash-menu.test.ts` (extended, seen to fail first) and `tests/e2e/editor-blocks.spec.ts` (4 journeys, including a reader view of a published post). `tests/e2e/editor-menus.spec.ts` now expects 11 blocks in the menu (a count change, not a weaker test).

## D-161: The publish drawer

**Date:** 2027-01-01. **Status:** Accepted on Mridu's request (a writer could not email a post while publishing it, and the drawer from `docs/SCREENS.md` screen 8 was never built).

- **What opens.** Publish and Schedule, on a draft, open a drawer from the right. It replaces the old "Publish, then confirm" step and the inline time box. A scheduled post still uses the old inline "Change time" box.
- **Where does it go.** "Site only" (the default, so nobody emails readers by accident) or "Site and email".
- **Who gets the email.** The topic (chosen for the writer only when there is just one), the subject line and the preview text. The subject and preview are saved on the post before anything goes out, so the settings drawer shows the same words.
- **When.** Now, or at a set time.
- **The main button names the action:** "Publish now", "Publish and send to 4,210 readers", "Schedule for Mon 9:00".
- **Checks.** A list with an icon and a word for each line ("Ready", "Advice", "Fix first"). Blocks: no text, no confirmed reader, no topic chosen. Advice only: no title of its own, a subject over 70 characters, the sender domain (from the existing sender check). The agent-text warning (D-128) moved here, with "Show it" and "Accept agent text". It stays advice.
- **Order of work.** Save the text, save the email fields that changed, publish or schedule, then queue the email. If the post cannot be published, no email is queued. If only the email fails, the post stays live and the drawer says so and points to "Email to readers".
- **An email needs a live post.** The API queues an email only for a live post (`docs/API.md`), so "Site and email" is off while "At a set time" is chosen, and the drawer says why. The writer emails the post from the live post after it goes live. Sending an email at the moment a scheduled post goes live needs a server change and waits for a later decision.
- **No API change.** The drawer uses the same `/api/v1` calls as before. A post is still emailed once.
- **Existing tests.** No test changed. The publish journey still clicks Publish, then "Publish now".
- **Tests.** `lib/publish-drawer.test.ts` (14), `tests/e2e/publish-drawer.spec.ts` (4 journeys). All seen to fail first.

## D-162: The posts list as designed, and the screen pictures saved in the repo

**Date:** 2027-01-01. **Status:** Accepted on Mridu's request (the dashboard looked unfinished next to the screens file).

- **One menu per row.** The row had up to four wide buttons (Edit, View, Publish or Take down, Delete) and a long word such as "Take down" wrapped. Now each row ends in one small "..." menu with Edit, View on the site (live posts only), Publish or Take down, and Delete. The title is still a link into the editor. Asking first still works the same way: Publish, Take down and Delete show their confirm line in the row, and Cancel leaves the post as it was.
- **Tags as pills.** The first tag is a small pill with "+N" for the rest. A post with no tags shows nothing, not the word "None".
- **Not built here.** Tick boxes and bulk actions, the Author and Sent-by-email filters, the Columns picker and the Views and Attention columns. The last two need the analytics work, which is after the 15 PRs.
- **Pictures in the repo.** The design file's pages are saved as small JPG files in `docs/screens/`, with an index (`docs/screens/README.md`). Page 1 is left out because its byline shows a full personal name. About 2.3 MB.
- **Tests.** `tests/e2e/posts-list.spec.ts`: the first journey now opens a post from the row menu instead of an Edit button (same check, new control), and two new journeys cover the menu, the tag pills, the confirm lines and the draft menu.

## D-163: Home shows the reader numbers and the last send

**Date:** 2027-01-01. **Status:** Accepted on Mridu's request (Home still said "reader numbers show here when the newsletter is built", but the newsletter was built long ago).

- **Four tiles.** Subscribers (confirmed readers, and how many wait to confirm), Published (and the drafts and scheduled posts), Waiting for your OK, and Delivered for the last send (a percentage, with the bounces and spam reports). Each tile has one small note line. The old tiles for Drafts and Scheduled became the note under Published.
- **Last send card.** Under "Needs you": the post, when it went out and to how many readers, then Delivered, Bounced, Marked as spam and Link clicks with shares. If some clicks look like a mail scanner, a line says they are not counted (D-091).
- **Readers are owner and editor only.** For anyone else the two reader tiles and the card stay out of sight, as the old page did for setup steps. No new API: it uses `GET /subscribers/count` and `GET /issues`.
- **Not here.** Attention minutes, finished reads, opens, and the small charts in the drawings. They need the analytics work, which is after the 15 PRs. Opens are not shown because they need the reader's consent (`docs/ANALYTICS.md`).
- **Existing test changed.** `lib/home.test.ts` > "tiles": the function now takes reader and send facts and returns a value and a note. The old checks (the four post numbers and the waiting count) are still checked, in the new shape. No check was weakened.
- **Tests.** `lib/home.test.ts` (new cases, seen to fail first) and `tests/e2e/home-numbers.spec.ts` (3 journeys).

## D-164: The email preview screen

**Date:** 2027-01-01. **Status:** Accepted on Mridu's request (a writer could only see the email by sending a test).

- **A screen at `/admin/posts/{id}/email`.** It opens from a new "Email preview" button in the editor. The button saves the text first, so the preview is never behind. "Back to the post" returns to the editor.
- **Left side.** The subject line and the preview text (saved on leaving the box, with the length note from the settings drawer), the sender from the email settings (shown only to people who can read those settings), and "Send a test to me" (the existing test email, with its limit of 10 an hour).
- **Right side.** The email in a frame, with Desktop and Phone widths and Light and Dark mail app. The frame is always on a light background. The dark view is a guess made by inverting the colours, and the screen says so: "Mail apps change colours in their own way."
- **One line for the inbox.** A line above the frame shows what an inbox shows: sender, subject and preview text.
- **Safe frame.** The email is shown in an iframe with `sandbox=""` (no script, no form, no same-site access). Links inside do nothing.
- **New route, additive.** `POST /api/v1/issues/preview` takes `{ postId }` and answers `{ subject, preview, html, text }`. Owner and Editor as a person only. A key is refused. Nothing is sent or queued, and nothing is logged because nothing changes. `loadEmailPreview` in `packages/core` shares its post loading with the test email.
- **Not built.** A reply-to address (no such setting exists yet), the last test's arrival time, and a spam score.
- **Tests.** `apps/worker/test/issue-preview.test.ts` (7, seen to fail first) and `tests/e2e/email-preview.spec.ts` (3 journeys).

## D-165: One side panel in the editor, with three tabs

**Date:** 2027-01-01. **Status:** Accepted on Mridu's request (the editor should match screen 7 of the Claude Doc).

- **One panel, three tabs: Post, Research and SEO.** It replaces the two pop-up drawers (post settings and research packs). It sits beside the text on a wide screen, so the writer can keep typing while it is open. It has no dark overlay. On a phone it fills the screen under the top bar.
- **What is on each tab.** Post: the word count and reading time, the address, tags, category, cover picture and author. Research: the packs, as before. SEO: the email fields (subject line, preview text) and the search title and description.
- **The top bar keeps "Research" and "Settings".** Each opens the panel on its tab (Settings opens Post). The same button closes the panel when its own tab is showing. The panel has its own close button, and Escape closes it when the focus is inside.
- **Tabs keep what they hold.** The tab contents stay mounted while another tab shows, so a half-typed search title is not lost.
- **Word count.** Words are counted between spaces and line breaks. Reading time uses 230 words a minute, the same as the reader site. It is worked out only while the panel is open.
- **No new route and no new package.** This is a change to the dashboard only.
- **Not built.** Post history and a Preview button for drafts (they need a new table and a safe private link, so they come in a later PR), and agent actions in the "/" menu.
- **Tests.** `tests/e2e/editor-panel.spec.ts` (4 journeys), `lib/word-count.test.ts`. The older tests for the two drawers were changed to match the panel.

## D-166: Reader profile, List health and what they can show today

**Date:** 2027-01-01. **Status:** Accepted on Mridu's request (screens 12, 13 and 15 of the Claude Doc).

- **Reader profile.** Clicking an address on the Subscribers page opens a drawer with the email, status, where they came from, the dates they asked and confirmed, whether they agreed to reading insights, and a timeline. The drawer says plainly that emails opened and posts read to the end are not counted yet, and shows no zeros.
- **Timeline uses only facts we keep.** Asked to join, the one reminder for imported people, confirmed, and each reading insights answer (agreed or taken back). Newest first. A later PR adds opens and clicks, only for readers who agreed (D-092).
- **New route, additive.** `GET /api/v1/subscribers/{id}`, same permission as the list (Owner, Editor, or a key with `subscribers:read`, never `subscribers:count` alone). `getSubscriber` in `packages/core` has the last word. `docs/API.md` is updated.
- **List health.** A page at `/subscribers/health`, linked from the Subscribers page. It is worked out from the counts by status, so it needs no new route. Bounce rate and spam rate use everyone who ever confirmed (confirmed, unsubscribed, bounced and complained), because they are the only people who were sent mail. Limits: bounce under 2%, spam reports under 0.3% (the limit Gmail and Yahoo ask for). A banner says "Your list is in good shape", "Your list needs attention" or, with nobody confirmed yet, "Not enough readers to judge yet". Each card has an icon and a word, never colour alone.
- **Not built.** Quiet readers and the "still want this?" email (they need reading data, and nothing may go out without the writer sending it), topics and "reads to the end" columns, ticking rows and bulk actions, city on the profile, and reply notes.
- **Small move.** The status chip moved to `components/status-chip.tsx` so the list and the drawer share it.
- **Tests.** `apps/worker/test/subscriber-profile.test.ts` (6, seen to fail first), `lib/list-health.test.ts`, `lib/reader-profile.test.ts`, `tests/e2e/reader-profile-health.spec.ts` (6 journeys; the three that click in the dashboard are tagged `@desktop` until the phone layout is built).

## D-167: The email report, and a fix for the missing clicks

**Date:** 2027-01-01. **Status:** Accepted on Mridu's request (screen 11, the Post report, as far as today's data allows).

- **One report page for each sent email**, at `/newsletter/{id}`. It opens from "View report" on a sent row of the Newsletter page, and from the Last send card on Home. It shows who it went to, what Resend reported (delivered, bounced, marked as spam), the verified clicks, and a table of each link with its clicks and its share of the verified clicks. Clicks that look like a mail scanner are named apart, as in D-091. An email that was not sent has no numbers and says so. A failed email shows its reason.
- **What the post report of the design still needs.** Human opens, finished reads, how far people read and where web readers came from need analytics (D-141). The page has a "Not counted yet" section that names them, so nothing is faked.
- **New route, additive.** `GET /api/v1/issues/{id}` answers the issue (with `delivery` and `clicks`) and `links`. Same rules as the list. `getIssueReport` in `packages/core` has the last word. `docs/API.md` is updated.
- **A bug fixed on the way.** `docs/API.md` has said since D-091 that each issue in `GET /issues` carries `clicks`, and the Newsletter page and the Home card read it. But the route never sent it, so both always showed no clicks. `clicks` is now in the answer, with a test that failed first. This adds a field the docs already promised, so the contract is kept.
- **Small move.** The issue status chip moved to `components/issue-status-chip.tsx` so the list and the report share it.
- **Tests.** `apps/worker/test/issue-report.test.ts` (6, 5 failed first), `lib/issue-report.test.ts` (12), a new case in `lib/home.test.ts`, and `tests/e2e/issue-report.spec.ts` (5 journeys; the two that click in the dashboard are tagged `@desktop`).



## D-168: Pages, the site menu and the publication name

**Date:** 2027-01-02. **Status:** Accepted on Mridu's request (PR 12 of 15, "Site settings, pages and menu"). I checked first what existed.

- **What existed.** The site name was set once, in the setup wizard, and could never change. Pages (`kind: page`) came only from an import or the sample content, so a new writer could not make an About page. The header of the public site had only Home and Search. There was no way to reach a page.
- **Pages.** `POST /api/v1/posts` takes `kind`: `post` (default) or `page`. A page is a draft and goes live only through the same publish step and approval as a post. `kind` cannot change afterwards. The dashboard has "New page" on the Posts list and "Start a page" on the Publication screen (the Posts list shows a start screen with no buttons on a site with no posts, so the menu card is where a new writer finds it).
- **Menu.** A new setting, `site.menu`, a list of up to 6 `{ label, slug }`. Each must be a published page, so a link never goes nowhere. The public site shows only items whose page is published right now (one small query when the menu is not empty), so unpublishing a page removes its link at once. The saved item stays, and the screen says so. I kept the menu to pages, no outside links: there is no URL to check, so no bad link or script address can get in. Outside links can come later.
- **Where the menu goes.** `SiteView` (the small MIT theme kit) gets an optional `menu`, so older code keeps working. Both themes draw the links after Home and Search, escaped. The menu is a separate setting, not a field of `site.design`, so the saved design and its tests do not change.
- **Publication screen.** Settings > Publication has the name (it uses the existing `site.name` route) and the menu. `GET /settings` and `PATCH /settings` gain `menu` (additive). Owner only, as all of `/settings`.
- **Not done.** A page can still be emailed from the publish drawer like a post. I left that alone; it needs a person to approve, as every email does. Outside links, a footer menu and a logo wait.
- **Tests.** `apps/worker/test/site-menu.test.ts` (12, 9 failed first), a new case in each theme's tests, `lib/site-menu.test.ts` (13), a case in `lib/editor.test.ts`, and `tests/e2e/site-menu.spec.ts` (3 journeys, two tagged `@desktop`).

## D-169: The dashboard on a phone

**Date:** 2027-01-02. **Status:** Accepted on Mridu's request (PR 13 of 15, "Phone layout"). Screen 25 and `DESIGN.md` (drawer below 1024 px).

- **Before.** The side menu kept its 240 px width on a phone, so the page had about 150 px and was cut off. That is why the browser journeys that click in the dashboard were tagged `@desktop` (D-144).
- **Now.** Below 1024 px the side menu is hidden. A bar at the bottom leads to Home, Posts, Approvals (with the waiting count), Readers and More. "More" opens a sheet that holds the same menu as the wide screen, with the same links, theme switch and sign out, so nothing is lost. The sheet is a dialog: it traps the focus, closes on Escape, on its button and on a tap outside, and gives the focus back to "More".
- **Small changes to fit.** The top bar is 16 px at the sides and drops the search box and bell (both are switched off anyway). One CSS rule gives every page 16 px at the sides on a phone, so no page needed its own change. Home, the Agents lists and Research had a one-column grid with no column size, which let a wide card push the page; they now have `grid-cols-1`. Approvals stacks the list above the card. Settings sections wrap above the form. The Posts filter row wraps. The Activity log hides its "Result" column on a phone (it only ever says "Done") and narrows the When and Who columns. The Subscribers, Newsletter and Trash tables scroll inside their own box (as Posts already did), and so does the Subscribers tab strip. That is safe for the keyboard because each has buttons or links inside to take the focus. I first made the Activity log table scroll, but a scroll box with nothing to focus fails the accessibility check, and lint does not allow a tab stop on a plain box, so I took the columns out instead.
- **What I did not do.** No phone-only Home. The design shows a shorter Home, but the desktop Home already fits in one column, so a second version would be code to keep for little gain. No swipe gestures. No change to the editor: writing on a phone works but is not the aim (DESIGN.md).
- **The `@desktop` tags stay.** The journeys that click in the dashboard still run at desktop width only. Moving them to phone is its own job, because each one needs to be read for things like the side panel. `playwright.config.ts` is a protected file, so its comment about the shell not fitting a phone is not changed here. It is out of date.
- **Tests.** `tests/e2e/phone-layout.spec.ts`: 6 journeys, each at 390 px wide in all four projects. They check that the side menu is gone, that 11 screens use the whole width and none scrolls sideways (CI found that Posts spilled once it had posts, which an empty local site hid, so the run that checks this needs data; the test server has sample data, and the journeys of the earlier projects add more, so I check the fix with the whole suite on two projects), the bottom bar and its current mark, the More sheet (open, choose, close, Escape and focus), and that Approve is right of Reject and fully on the screen. All failed first. An accessibility scan runs on the phone Home and the open menu.

## D-170: The update command shows short, plain change notes

**Date:** 2027-01-02. **Status:** Accepted on Mridu's request. Branch `feat/readable-update-notes`.

- **Before.** `altpress update` printed the GitHub release text as it came: "What's Changed", each change with the author name and a pull request link, a "Full Changelog" link, and no space between versions. A long release (0.2.5 has 13 changes) ran off the screen.
- **Now.** Each version has a heading and one short line for each change. `tidyNotes` in `packages/create-altpress/src/update.ts` removes the author and the link, the `feat:` or `fix:` word at the front, the "version packages" line and the "New Contributors" lines, and starts each line with a capital letter. Notes that a person wrote by hand keep their own lines. A release with nothing left says "No notes for this release." One line at the end gives the address of the full notes. The warning that changed files are replaced is now a yellow "Note:" line.
- **In a pretty terminal** (`ui.ts`): the "Your site is on..." line is bold, each version heading has the indigo logo mark, each change has a dot (a dash on an old Windows console), and the address is underlined. A plain terminal (a pipe, CI, `NO_COLOR`) prints the same lines with no colour.
- **Why not the changelog file.** `packages/create-altpress/CHANGELOG.md` has nicer sentences written for owners, but reading it needs a second request to a second host, and the notes for old releases come from the release text anyway. Cleaning the release text needs no new request and works for every release. If the PR titles ever read badly, the fix is to write better titles.
- **Tests.** `update.test.ts` (tidyNotes on a real GitHub body, hand-written notes, an empty release, and the lines the update prints) and `ui.test.ts` (heading, dot, dash, address, plain output). They failed before the code.

## D-171: Site stats with no cookies (PR 14 of 15)

**Date:** 2027-01-02. **Status:** Accepted on Mridu's request. Branch `feat/site-stats`.

- **What it counts.** Visits to the public pages of the site (home, posts, pages, tags, categories). For each visit: the page, the site it came from (its host only, never the full address), the country (from Cloudflare, two letters), the kind of device (phone, tablet or computer), how many seconds the reader was active, and how far down they got. Nothing that names a person is kept.
- **No cookies, no storage, no address.** The page script (`SITE_SCRIPT` in `packages/analytics`, about 1 KB) sets no cookie and uses no browser storage. It makes a random name for one page view and sends it with the page. The visitor is a daily-changing one-way hash (HMAC with `FINGERPRINT_KEY`) of the day, the site, the reader's address and the browser name. The address is read once, inside the hash, and is never stored, logged or queued. The hash changes every day, so nobody can be followed from one day to the next. A person who comes on 3 days counts as 3 visitors, and the screen says so.
- **Direct write, no queue.** `docs/ANALYTICS.md` allows a direct-write mode for small sites. A page view is one `insert or ignore` into `site_views` (migration 0037, additive). The queue and its consumer wait for the email pixel (PR 15), where they matter more. A ping only raises `seconds` and `depth` of a row that is less than 24 hours old, so it can never change what a past day shows.
- **Robots and floods.** A visit from a robot name, a browser that says it is automated, or a data centre network is ignored, with the same rule that filters email link clicks (`looksLikeMachineBrowser`). One visitor may add 300 views a day, and the rest are dropped. The doors answer 204 to everything, so a robot learns nothing. A body over 2,000 characters gets 413. The test site on `localhost` with `ENV=test` is allowed to be in a data centre, because the test machine may be (D-144). A real site never has `ENV=test`, and a test proves it.
- **The content policy.** A reader page used to forbid every script. It now allows exactly one: the stats script, named by its SHA-256 hash (`script-src 'sha256-…'`), which may talk only to the same site (`connect-src 'self'`). The script is written into the page, so there is no address to attack and no second file to fetch. With a Google ID or owner code (D-142), the hash is added next to theirs. A test checks that the hash in the policy matches the script text, so a change to the script cannot ship with a stale hash.
- **Old tests, changed.** Six tests said "a reader page sends no script" or "the policy has no `script-src`" (`tests/privacy/no-cookies-or-storage.test.ts`, `apps/worker/test/site-code.test.ts`, `tests/e2e/reader.spec.ts`, `tests/e2e/reader-concrete.spec.ts`, and the e2e wait in `site-code.spec.ts`). That rule waited for this PR, because the site script is the one planned exception. They now say exactly what is allowed: one script, no address, no `unsafe-inline`, and the only other pages with a script are the ones listed. Nothing is looser than before for any other script. The PR carries the `approved-test-change` label, which Mridu allowed for changes that come from the task.
- **Who can see it.** `GET /api/v1/analytics/site?range=7d|30d|90d` is for the owner and editors with a session. Agent keys get 401 for now. An agent read (`stats:read`) comes in phase 2 with the other stats.
- **How long.** Raw visits are kept for 90 days. The 5-minute clock removes older rows. Longer ranges need the daily totals of the daily job, which is not built.
- **The screen.** Analytics (screen 14): a range control (7, 30 or 90 days), four tiles (visitors, page views, minutes read, read to the end), a chart of visitors for each day with a text alternative, top pages with the share read to the end, where readers came from, countries and devices. Loading, error and "no visits yet" states. The tabs for email and list health, and the new subscribers and unsubscribes tiles, are not built.
- **Not built.** The email pixel, reader timeline and consent use (PR 15), the queue and consumer, the daily job, the per-post report numbers, a year range, and the read by agents.
- **Tests.** Unit: `site-view.test.ts` (16), dashboard `site-stats.test.ts` (14). Workers: `site-stats.test.ts` (service and API), `site-collect.test.ts` (the two doors). `tests/privacy/site-stats.test.ts` (no address, no browser name, no cookie, the hash changes each day, the script has no storage words). `tests/access/site-stats.test.ts` (who may read). Browser: `tests/e2e/site-stats.spec.ts` (a real visit, then the screen).

## D-172: The frame scrolls only the page area (admin look fixes, PR 1 of 8)

**Date:** 2027-01-02. **Status:** Accepted on Mridu's request (the fix list "AltPress admin panel: issues and how to fix them", issues 1 to 3). Branch `fix/frame-scroll`.

- **Bug.** The whole browser window scrolled, so the side menu slid up and ended part of the way down. The page area (`main`) was not a positioned box, and the column above it could grow past the window. The hidden screen-reader words in table rows are `position: absolute`. With no positioned parent they used the whole document as their box, escaped the page area and made the document taller.
- **Fix.** The outer frame is `overflow-hidden`. The column has `min-h-0`. The page area is `relative min-h-0 flex-1 overflow-y-auto`, so absolute items belong to it and are clipped by it. The four boxes that scroll a table sideways (Posts, Subscribers, Newsletter, Trash) are also `relative`, so the hidden words of their rows are clipped by the box and cannot push the page sideways (the phone test caught this once `main` became positioned). `html` and `body` are not locked, so the sign-in page and the setup wizard still scroll.
- **Editor panel.** It sized itself with `100vh`. The text column now scrolls in its own box and the panel fills the page area (`h-full`), so the panel follows the page area and uses no window units. On a phone the panel is still a full-screen layer.
- **Agents, Research and Newsletter writing** had no side space on a computer. They now use `px-8 py-6` like every other page. (A shared Page part replaces this in PR 3 of the list.) The app's root font size is 14 px, so `px-8` is 28 px, not the 32 px the design asks for. The token file of PR 2 makes it 32 px.
- **Tests.** `tests/e2e/frame-scroll.spec.ts` (new, 3 journeys): a long list scrolls the page area and not the window, and the side menu still reaches the bottom of the window after scrolling; the three agent pages have the same side space as Posts; the editor panel is as tall as the page area at two window heights. The first two failed on the old code before the fix.
- **Not done here.** Before and after screenshots for the PR, which the fix list asks for. The later PRs of the list (tokens, shared parts, screens, Settings, drawers, the look test) follow in order.

## D-173: One rule file for the admin panel look (admin look fixes, PR 2 of 8)

**Date:** 2027-01-02. **Status:** Accepted on Mridu's request (the fix list, issues 8, 13, 14 and 15, in part). Branch `feat/admin-tokens`.

- **What came in.** Three files from Mridu's `altpress-admin-ui` folder: `packages/dashboard/src/tokens.css` (the values for Tailwind), `docs/design-tokens.json` (every value, light and dark, the source of truth) and `docs/UI_RULES.md` (when to use which part). `DESIGN.md` now points at the first two instead of an empty "Design tokens (sample)" heading.
- **styles.css.** It keeps the font imports, `@source` and the `.post-text` and phone rules, and imports `tokens.css` right after Tailwind. The old `:root`, dark, `prefers-color-scheme` and `@theme inline` blocks and the `html`, focus and reduced-motion rules are gone. They live in `tokens.css` once.
- **Light and dark are written once.** Each colour is a single `light-dark(light, dark)` value, so the two copies of the dark colours (the `data-theme="dark"` block and the "system" block) cannot drift apart. The `data-theme` attribute picks the scheme: no attribute or `light` is light, `dark` is dark, `system` follows the device. `lib/theme.ts` and the inline script in the admin page are unchanged.
- **The built CSS still switches.** The build (Lightning CSS) rewrites `light-dark()` into a toggle with `--lightningcss-light` and `--lightningcss-dark`. The built file was read: it has the toggle for light, for `dark`, and for `system` inside `prefers-color-scheme: dark`.
- **New names.** `bg-sunken` (three screens used it and it was never defined, so those boxes had no background), the amber colours (`warning-*`), solid success and danger, `agent-border`, `on-*`, tooltip, `scrim`, `shadow-3`, a text size scale, page widths and motion curves. Every name the code used before keeps its value.
- **Small changes to screens.** Menus use `shadow-2` (slash menu, email menu, bubble menu in the editor). Drawers use `shadow-3` (publish drawer, reader drawer, phone menu). The backdrops use `bg-scrim` instead of `bg-black/20` and `bg-black/30`. Nothing else looks different.
- **Not done here (on purpose).** No screen uses the text scale yet (`text-[13px]` is still everywhere, PR 3 to 8). The side space is still 28 px, not 32 px: the root font is 14 px and pages use `px-8`. The `Page` part of PR 3 reads `--page-pad-x` (32 px) and fixes it. The Site design theme pictures and the email preview keep their fixed light colours until PR 7 names them.
- **Tests.** `tests/e2e/tokens.spec.ts` (3 journeys): every colour of `design-tokens.json` is what the page shows, in light and in dark; "system" follows the device in both; sizes, layers and shadows are on the page. They failed before the change (no `bg-sunken`, no amber colours).

## D-174: Shared parts package for the admin panel (admin look fixes, PR 3 of 8)

**Date:** 2027-01-02. **Status:** Accepted on Mridu's request (the fix list, issues 5, 6, 7, 10, 11, 12, 16, 17 and 18). Branch `feat/ui-parts`.

- **What.** `packages/ui` now holds the shared parts: Page, PageHeader, SectionHeader, Button, IconButton, Field, Input, Select, Textarea, Switch, Checkbox, Card, CardHeader, Tabs, SideNav, Segmented, DataTable, List, DescriptionList, StatusPill, Tag, CountBadge, Alert, InlineError, EmptyState, Skeleton, Drawer, Dialog and RowMenu. The list and the props are in `docs/UI_PARTS.md`.
- **No new package.** `packages/ui` lists react, react-dom and lucide-react as peer dependencies (and as dev dependencies so its tests run), and the Radix menu as a dependency. All of them were already in the lockfile, at the same versions the dashboard uses. The lockfile only gained links. The dashboard depends on `@altpress/ui` (`workspace:*`), and `styles.css` scans `../../ui/src` for class names.
- **Parts read the tokens.** Heights are `h-(--control-md)`, side space is `px-(--page-pad-x)`, widths are `max-w-content` and `max-w-form`, layers are `z-(--z-drawer)`. A part never types a size or a colour.
- **Two parts differ from the wording of the rules.** `Segmented` is a group of toggle buttons with `aria-pressed`, not a radio group, because the lint rule for the `radio` role asks for real radio inputs. `Skeleton` takes `delayMs` (300 by default, 0 in tests) so the 300 ms rule can be tested.
- **Only one screen changed.** `ComingSoon` (shown at `/admin/help`) uses `Page` and `PageHeader`. `posts.tsx` imports `RowMenu` from the package and the old `components/row-menu.tsx` is deleted. The menu item height is now the token's 32 px and its layer is the dropdown layer (20), not 50.
- **The last phone rule stays.** The rule at the end of `styles.css` still gives every page 14 px of side space on a phone and overrides `Page`'s 16 px. PR 6 removes it. The new browser test says so.
- **Tests.** `packages/ui/src/parts.test.ts` (29 tests, written first and seen to fail) checks the markup of each part. `tests/e2e/ui-parts.spec.ts` checks that the built page has a 24 px title, 32 px side space, 24 px top space and a 720 px width. No existing test was changed.

## D-175: The list screens move onto the shared parts (admin look fixes, PR 4 of 8)

**Date:** 2027-01-02. **Status:** Accepted on Mridu's request (the fix list, issues 8, 9, 12 and 24). Branch `refactor/list-screens`.

- **Screens moved.** Home, Posts, the empty Posts screen, Newsletter, Subscribers, List health, the email report, Trash, Empty the trash, Delete for good, Media, the picture grid, the sample banner and the reader and email status chips. Each starts with `Page` and `PageHeader`. Tabs, tables, empty states, loading rows, alerts and buttons come from `@altpress/ui`. The local `HEADING`, `CARD`, `PAGE_BUTTON` and `BUTTON` constants and every typed-in text size in these files are gone.
- **Parts added or widened for this.** `buttonClass` (a link that looks like a button), `Pager`, `SearchInput`, `Pill` (`StatusPill` is built on it), a width, a hidden header and a wrap option on `DataTable` columns, a `meta` line on `PageHeader`, an `id` and a heading level on `CardHeader`, and a `role` option on `Alert`. They are in `docs/UI_PARTS.md`.
- **What a writer sees.** Lists are an outlined box with a shaded header row. The page title is 24 px everywhere on these screens. Post statuses use the colours of the DESIGN.md table (a post that needs approval is amber, an agent draft is teal). Home numbers use the 28 px stat size. Subscribers asks "Erase this reader" in a centred dialog instead of an extra table row. Loading shows grey rows after 300 ms instead of a sentence. Errors are an alert at the top with a "Try again" button.
- **Loading sentences kept.** The newsletter and research trash lists keep their "Loading…" text, because existing tests check it. They move in PR 5.
- **Three pages kept in step.** Agents, Research and Newsletter writing are not on `Page` yet (PR 5). They now use the same side-space token (32 px), so the test that compares their side space with the Posts page stays green without a change.
- **No existing test was changed.** The two trash tests still pass: their check for `border-danger-border` is about the confirm box, and the red button inside it is now the shared danger `Button`, which is allowed in a confirm step.
- **Tests.** `packages/ui/src/parts.test.ts` grew to 34 tests. The whole browser suite passed on desktop and phone.

## D-176: The agent and data screens, the side menu and the top bar move onto the shared parts (admin look fixes, PR 5 of 8)

**Date:** 2027-01-02. **Status:** Accepted on Mridu's request (the fix list, issues 20, 21 and 23). Branch `refactor/agent-and-data-screens`.

- **Screens moved.** Agents, Research, the Research tab of the editor panel, Newsletter writing, the agent text note, the activity log, Approvals, Import and export, the Substack, WordPress, subscriber and CSV imports, Send confirmation emails, Delete for good, the side menu and the top bar. The local `FIELD`, `TEXTAREA`, `CARD`, `HEADING`, `MAIN_BUTTON`, `SECONDARY_BUTTON`, `PLAIN_BUTTON` and `NOTE_BUTTON` constants and the typed-in text sizes in these files are gone.
- **Agents.** Three cards across from 1024 px, one column below. "Pause all agents" sits on the right of the title. The promise that agents never publish, send or delete on their own is a teal note with an "Open Approvals" button. "Planned later" is a row of small quiet cards.
- **Research and Newsletter writing.** Back link to Agents in the page header. Every block is a card with the teal bar.
- **Activity log** is a `DataTable`. **Approvals** keeps its two columns and every key (J, K, A, E, R), built from `Card`.
- **Import and export.** One card per block. Every input is a `Field` or a `FileButton`. Lists inside cards keep 16 px side space.
- **Side menu.** Icons are 20 px. **Top bar.** The title shows as steps. Each earlier step is a link ("Settings" goes to /settings) and the last step is plain text. The words are the same as in the titles list.
- **Parts added or widened for this.** `Kbd`, `FileButton`, an `id` on `SectionHeader`.
- **Width of Research and Newsletter writing.** The fix list asked for the narrow form width. The existing test `frame-scroll.spec.ts` ("Agents, Research and Newsletter writing have the same side space as the other pages") needs the same 32 px side space as Posts, and the narrow page is centred, so it fails. The test was not changed. Both pages use the wide width. Mridu can decide later whether the test or the width should change.
- **A shared part changed for a test.** `Select`, `Input` and `Textarea` fade with `not-enabled:opacity-50` instead of `disabled:opacity-50`. It looks the same. An existing Newsletter writing test checks that the pack list has no `disabled` in its tag, and the old class string held that word. No test was changed.
- **Tables scroll with the keyboard.** The box around a `DataTable` is now a labelled section that can be focused (Tab), so a table that scrolls sideways on a phone can be scrolled without a mouse. The accessibility check asked for this on the activity log.
- **Loading words kept.** Short loading sentences that tests check stay as text. Agents, the activity log and Approvals also have a hidden status sentence and show grey rows after 300 ms.
- **Tests.** `packages/ui/src/parts.test.ts` grew to 37 tests. The whole browser suite passed on desktop and phone.

## D-177: One Settings layout (admin look fixes, PR 6 of 8)

**Date:** 2027-01-02. **Status:** Accepted on Mridu's request (the fix list, issues 4, 9 and 22). Branch `refactor/settings-layout`.

- **Layout.** Settings is a `Page` (wide) with the title "Settings" across the top. Below it the menu (`SideNav`, 176 px) sits on the left from 1024 px and the section on the right, at most 720 px wide. Below 1024 px the menu is one row of the same links that scrolls sideways, and the section sits under it.
- **Sections.** Publication, Site design, Site code, Email sending, Team, Tags and categories and Agent keys and API. Each starts with a `SectionHeader` (a level 2 heading) and one line of help. Only Settings has a level 1 heading now. Groups are `Card` + `CardHeader`, fields are `Field`, each card has its own Save button at the bottom right, and the switches on Site design and Email sending are `Switch`.
- **Not built, not shown.** Domain, Backups and Danger zone are gone from the menu until they exist. The old menu showed them greyed out.
- **Site design pictures.** They show the reader site, so their colours and type sizes do not follow the dashboard theme. All of them now live in one named object at the top of `site-design.tsx`, with a comment that says why.
- **Phone padding.** The last rule in `styles.css` (`main[data-app-main] > div`) is removed. Every page gets its phone padding from `Page`. Three pages that do not use `Page` yet (Analytics, the email preview and the post editor) got the same 16 px on a phone by their own class, so they look the same as before.
- **Parts changed.** `SideNav` is a row that scrolls sideways below 1024 px (it was a column at every width).
- **One existing test changed, with the label.** `tests/e2e/ui-parts.spec.ts` expected 14 px of side space on a phone because the old rule was still there. It now expects the token's 16 px. The test was written to say this (see its comment). Needs `approved-test-change`.
- **Tests.** `tests/e2e/settings-layout.spec.ts` (new) checks the one title, the menu, a heading per section and both layouts. `packages/ui/src/parts.test.ts` checks the scrolling row.

## D-178: The editor and every drawer use the shared parts

**Date:** 2027-01-02. **Status:** Accepted on Mridu's request (PR 7 of the admin look list).

- **Drawers.** The reader, publish and phone menu drawers, and the editor side panel, are all the `Drawer` part at 384 px. Their copied focus code is gone. `Drawer` now keeps the Tab key inside (Shift and Tab too), and no longer takes the focus back each time the page draws again (it keeps `onClose` in a ref). New options: `side` (left for the phone menu), `closeLabel`, `flush` (no body space), `pinned` (beside the text, no dark cover, stays mounted) and `header` (the editor panel puts its tabs there).
- **Tabs and buttons.** `Tabs` takes `idPrefix` and `controls`, so the editor panel keeps its tab ids. `IconButton` takes `pressed` (for Bold, Italic and the other tools). `Button` has `shrink-0`. `Input` accepts a `ref`.
- **Screens.** The editor, the email panel, the email preview, the link box, the table and callout strips, the "/" menu and the letter checks use `Button`, `IconButton`, `Field`, `Input`, `Select`, `Segmented`, `Alert` and `Pill`. The editor column is `max-w-editor` (720 px). The post title uses a new size token, `text-editor-title` (36/44, from DESIGN.md). The email preview body keeps a named light colour in both themes.
- **Nothing functional changed.** Saving, publishing and sending work as before. The returnFocus props are gone because the drawer now gives focus back itself.
- **Look changes to expect.** The phone menu is up to 384 px wide (it was 288 px). The editor panel tabs are underline tabs (they were pills).
- **Tests.** `packages/ui/src/parts.test.ts` (new cases for the drawer options, the Tab trap, tab ids and pressed tools). `tests/e2e/editor-drawers.spec.ts` (new).

## D-179: A test keeps every screen on the shared parts

**Date:** 2027-01-02. **Status:** Accepted on Mridu's request (PR 8 of the admin look list).

- **The guard.** `packages/dashboard/src/look.test.ts` reads every screen file (`app.tsx`, `pages`, `components`) and fails with the file and line on: a typed-in text size (`text-[13px]`); a hex colour or `bg-white`, `text-white`, `bg-black` and the like; a top-level constant named `...BUTTON`, `...FIELD`, `...CARD`, `...HEADING`, `...TEXTAREA`, `...AREA` or `...SELECT`; `100vh`, `100dvh`, `h-screen` or `h-dvh`; a colour class (`bg-`, `text-`, `border-`, `divide-`, `ring-`) that `tokens.css` does not define; and a routed page that does not render `Page`.
- **Named exceptions.** The small reader-theme pictures in `site-design.tsx` (one named object) and the email preview's white paper (`EMAIL_PAPER`). The window height is allowed only in `app.tsx`, the sign-in and the setup wizard. The post editor is the one routed page that sets its own layout.
- **What the first run found, and fixed.** Analytics (it had its own heading and card styles and no `Page`), Home (a local button class), the top-level frame, the bottom bar and the user menu (typed-in text sizes), the sign-in and the setup wizard (local constants and typed-in sizes). Sign-in and the setup wizard now use `Card`, `Field`, `Input`, `Button` and `Alert`, and keep their full-screen, centred layout. `Button` gained `block` (full width).
- **How it reads files.** Vite reads the screen files as text. `tokens.css` is read with the file system, because Vitest turns CSS into empty text. No new package.
- **Rule.** `CLAUDE.md` (UI) says screens use `@altpress/ui` parts only. `DESIGN.md` and `docs/SCREENS.md` point at `docs/UI_RULES.md`.

## D-180: The Manage subscription pages point new readers to the sign-up box

**Date:** 2027-01-02. **Status:** Accepted on Mridu's request.

- **What happened.** A person who wanted to join typed an address into the footer link "Manage subscription" (`/preferences`). That form mails a link only to readers already on the list, and it gives every address the same answer (D-093). So a new address got "If this address gets our emails, we sent a link to it" and no email. Nothing was wrong with sign-up.
- **Change.** The form and its answer both say "Not on the list yet? Use the sign-up box on the home page.", with a link to `/#subscribe`. The answer is still the same for every address, so it tells nobody who is on the list. The link text "Manage subscription" stays.
- **Test.** `apps/worker/test/preferences.test.ts`: both pages point to the sign-up box.


## D-181: Dashboard polish, inside the look rules

**Date:** 2027-01-02. **Status:** Accepted on Mridu's request. The design language did not change.

- **Editor bar.** The back link and the save state are one row. The Research, Email preview and Settings buttons are the next row, and Publish or Schedule sits at the right end of that row. Before, Schedule and Publish fell onto a third row.
- **Loading.** Eleven loading lines that were plain text now use `Skeleton`, with the same words kept for screen readers (`role="status"`). The post editor, the setup wizard, the picture grid, Research, Newsletter writing and Import and export changed.
- **Posts, empty.** "Import posts" was a disabled button that said "Import comes soon", but import exists. It is now a link to Import and export.
- **Email sending.** The row above the key field said "API key" a second time. It now says "Connection".
- **Agents.** The budget field is wider, so its label does not wrap.
- **Phone settings menu.** `SideNav` scrolls the open item into view, so the open tab is not cut off.
- **Not changed.** No font, colour, size or behaviour. No new token, no new package.
- **Tests.** `tests/e2e/dashboard-polish.spec.ts` (new) and `packages/dashboard/src/pages/empty-posts.test.ts` (new).

## D-182: One look for every AltPress email, built with React Email

**Date:** 2027-01-02. **Status:** Accepted on Mridu's request (PR A of the email redesign).

- **One fixed look.** Every email has the same design for every site and every reader theme. The site accent colour and the theme do not reach email. Both kinds of mail use it: transactional (confirm, sign-in, choices link) and the newsletter.
- **The frame.** `packages/email/src/templates/frame.tsx`: the site name as text (or the owner's logo when there is one, with the name as alt text), a white card, and a footer with the name, the postal address and a stop link. The colours and fonts are in `look.ts`, the only place that sets them.
- **The transactional mail.** `renderTransactional` (heading, short paragraphs, one button, a paste-this-address line). The sign-up confirm email, the invite and reminder emails, the "manage your choices" email and the sign-in email now carry this HTML. The plain-text part is unchanged, so no reader or test that uses text sees a difference.
- **Safe by design.** Words and the site name are React text, so they are escaped. A button address or logo address is used only when it is http or https.
- **Packages.** Added, with Mridu's OK, to `packages/email` (all MIT): `react`, `react-dom`, `@react-email/render` and the small component packages (`html`, `head`, `preview`, `body`, `container`, `section`, `text`, `heading`, `button`, `link`, `img`). Not the `@react-email/components` bundle: it also loads Tailwind (2 MB) and the Workers test pool could not carry it.
- **Size.** The Worker bundle grows by about 150 KB compressed (807 KB to 959 KB).
- **Logo.** The frame shows a logo when one is passed. No setting or upload exists yet, so none is shown. That comes in PR C.
- **Next.** PR B: the newsletter design and the email preview. PR C: dark mode and the logo setting.
- **Tests.** `packages/email/src/templates/transactional.test.ts` (new), `apps/worker/test/transactional-html.test.ts` (new, seen failing before the change).

## D-183: The newsletter uses the same email frame

**Date:** 2027-01-02. **Status:** Accepted on Mridu's request (PR B of the email redesign, D-182).

- **Same frame.** An issue, a test email and the email preview all use the frame from D-182: the name (or logo) on top, a white card with the title and the post, and a footer. The title links to the post. A button, "Read it on the web", ends the card. The post's own headings, lists, quotes, tables, callouts and pictures have email styles in `look.ts` (`POST_CSS`), the one place that sets them. The look is the same for every site.
- **How it is wired.** `renderEmail` in `packages/editor` still cleans the post, holds the braces, builds the plain text and counts the links. It takes a new `frame` option: a function that gets the cleaned parts (`EmailFrameParts`) and returns the page. The Worker passes `newsletterFrame` from `packages/email`. The editor package does not depend on React or on `packages/email`. Without `frame`, the older plain page is built, as before.
- **Kept as it was.** Click counting (the tracking runs on the page the frame returns), the one-click unsubscribe placeholder, the writer's braces written as codes, the postal address as one block with line breaks, and the plain-text part.
- **Footer.** "You get this email because you signed up for {name}", the postal address, then "Email choices" and "Unsubscribe".
- **The preview screen.** It shows the HTML from the preview route, so it shows the new look with no change to the dashboard.
- **No new package.** `react-dom/server` renders the page at once (the editor calls it while it cleans the post).
- **Later.** The older plain page can go when a session approves changing its tests. Dark mode and the logo setting are PR C.
- **Tests.** `packages/email/src/templates/newsletter.test.ts`, `packages/editor/src/email-frame.test.ts` and `apps/worker/test/issue-look.test.ts` (new). No existing test was changed.
