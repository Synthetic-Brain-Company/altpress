# AltPress

Open-source, self-hosted blog and newsletter for writers, creators and journalists, built for the AI agent age. Each owner runs their own copy on their own Cloudflare account and owns their posts, their list and their keys. Tagline: **Your words. Your audience. On your own press.** Ownership is the product: if a change makes it harder for a writer to take their data and leave, it is a bug. Agents draft, people decide: if a change lets an agent publish, send or delete without a human approving it, it is a bug.

Status: the first version is built and tested but not yet tried on a real site (see `docs/ROADMAP.md`). The commands below exist, except that `pnpm size` only prints a notice. Lines marked **(proposed)** come from the planning docs and are not confirmed by Mridu yet. See "Open decisions" at the end.

---

## Behavioral guidelines

These four rules apply to every task. They come from Andrej Karpathy's observations on common LLM coding mistakes (the guideline text is MIT licensed). They favour caution over speed. For a trivial task, use judgment.

### 1. Think before coding

**Don't assume. Don't hide confusion. Surface tradeoffs.**

- State your assumptions. If you are unsure, ask.
- If a request has more than one reading, show them. Do not pick one silently.
- If a simpler way exists, say so. Push back when needed.
- If something is unclear, stop. Say what is unclear. Ask.

### 2. Simplicity first

**Write the minimum code that solves the problem. Nothing speculative.**

- No features beyond the request.
- No abstraction for code that is used once.
- No flexibility or settings that nobody asked for.
- No error handling for cases that cannot happen.
- If 200 lines could be 50, rewrite it.

Ask: "Would a senior engineer call this overcomplicated?" If yes, simplify.

### 3. Surgical changes

**Touch only what you must. Clean up only your own mess.**

- Do not "improve" nearby code, comments or formatting.
- Do not refactor what is not broken.
- Match the existing style, even if you would write it another way.
- If you see unrelated dead code, mention it. Do not delete it.
- Remove imports, variables and functions that YOUR change made unused. Leave older dead code alone unless asked.

The test: every changed line traces back to the request.

### 4. Goal-driven execution

**Define success. Loop until it is proved.**

- "Add validation" becomes "write tests for bad input, then make them pass".
- "Fix the bug" becomes "write a test that shows it, then make it pass".
- "Refactor X" becomes "tests pass before and after".
- For a task with several steps, state a short plan:

  ```
  [step] → verify: [check]
  [step] → verify: [check]
  ```

Strong success checks let you work alone. Weak ones ("make it work") force constant questions.

These rules work if diffs have fewer needless changes, fewer rewrites come from overbuilding, and questions come before the code, not after the mistake.

---

## Source of truth

Order of authority: **this file > session prompt > `docs/PRD.md` > `docs/ARCHITECTURE.md` > other docs.**
If a session prompt or a doc conflicts with this file, follow this file, point out the conflict and ask. If a decision in any doc looks wrong, say so and stop. Do not change it on your own.

Read only what the task needs:

| Task | Read |
|---|---|
| Product scope, what ships in the MVP and what waits | `docs/PRD.md` |
| Workers, data, queues, Workflows, Durable Objects, email flow | `docs/ARCHITECTURE.md` |
| Any change to `/api/v1` or an MCP tool | `docs/API.md` (the contract. Agents and scripts depend on it) |
| Helper agents (Research, Newsletter writing, Import helper), tools, guardrails | `docs/AI_AGENTS.md` |
| Tracking, consent, Attention Score, analytics tables | `docs/ANALYTICS.md` |
| Secrets, encryption, auth, threat list | `docs/SECURITY.md` |
| Any UI work | `DESIGN.md` (root) and `docs/SCREENS.md` |
| CI/CD, releases, the setup and update commands, self-hosting | `docs/DEPLOYMENT.md` |
| Writing tests | `docs/TESTING.md` |
| Why something was chosen | `docs/DECISIONS.md` |
| What to build next | `docs/ROADMAP.md` |
| Start of every session | the last 2 entries of `docs/SESSION_LOG.md` only |

`docs/AI_AGENTS.md` is about the AI agents inside the product. `AGENTS.md` in the root is the entry file for AI coding agents that are not Claude. Other agents start there, and it points here.

AltPress is open source, so `docs/`, `DESIGN.md` and the rest are committed, unlike Passby. Never put secrets, real subscriber data or private planning notes in them.

PRD, ARCHITECTURE, AI_AGENTS, ANALYTICS, SCREENS and `DESIGN.md` started as copies of the planning docs (15 Dec 2026). The repo files are now the master copies (D-013). Lines in them that say "you" or "I suggest" were written for Mridu during planning: read them as proposals.

---

## Stack

Versions are pinned in `package.json`. Do not upgrade a major version without asking.

- **Language:** TypeScript (strict) everywhere
- **Monorepo:** pnpm workspaces + Turborepo. **pnpm only.** Never npm, yarn or bun (users install with `npx @altpress/altpress@latest`, which is fine: that is the product's own command, not ours)
- **Runtime:** Cloudflare Workers, **one Worker per site** (proposed). D1, R2, KV, Durable Objects, Queues, Workflows, Cron Triggers, Turnstile, rate limiting binding, Images binding, Workers static assets
- **Reader site:** Astro 7 with the Cloudflare adapter (proposed)
- **Dashboard:** React at `/admin` as one client-only Astro island, TanStack Router + TanStack Query, Tailwind CSS 4, Radix primitives, Lucide icons (proposed)
- **Editor:** Tiptap, MIT open-source extensions only. Our own extensions for embeds, callouts and the paywall line
- **API:** Hono + Zod + Hono OpenAPI, at `/api/v1`. Docs at `/api/docs`
- **MCP:** `/mcp`, Cloudflare Agents SDK `createMcpHandler` (stateless, Streamable HTTP) + `workers-oauth-provider`
- **Database:** D1 (SQLite) + Drizzle ORM. FTS5 for site search
- **Auth:** Better Auth with the Drizzle adapter on D1. Magic links, passkeys, optional Google and GitHub. No passwords by default (proposed)
- **Email:** Resend for newsletters (broadcasts) and transactional mail, behind our `EmailProvider` interface. **Confirmed by Mridu (13 Dec 2026).** All Resend keys and IDs are stored encrypted in D1
- **AI:** Cloudflare Agents SDK + AI SDK (`ai` package) + AI Gateway. Workers AI by default; the owner's own Claude, OpenAI or Google key if they add one
- **Payments (after MVP):** one `PaymentProvider` layer. Razorpay first, Stripe second (proposed)
- **Lint and format:** Biome
- **Tests:** Vitest with Cloudflare's Workers pool (tests run inside workerd with local D1, KV, R2, Queues and Durable Objects), Playwright (E2E), axe-core
- **Releases:** Changesets. CI via GitHub Actions
- **Licence:** AGPL-3.0 for the app. MIT for themes, the SDK and the embed script (proposed)

---

## Repo map

Proposed layout. Phase 0 creates it. Change this map in the same PR that changes the layout.

```
apps/
  worker/          the one Worker: entry file sends /api/*, /mcp, /auth/*, /webhooks/* to Hono and the rest
                   to Astro. Exports the queue consumer, cron handler, Workflows and ALL Durable Object classes
packages/
  core/            the service layer: createDraft, publishPost, sendIssue... Permissions, approvals, activity log
  api/             Hono routes for /api/v1 + OpenAPI
  mcp/             MCP tools (each checks its own scope)
  dashboard/       React app mounted at /admin
  editor/          Tiptap extensions + renderers: post JSON → web HTML, email HTML, Markdown, plain text
  db/              Drizzle schema, D1 migrations, query helpers
  auth/            Better Auth config, roles, agent keys
  crypto/          AES-256-GCM secret storage, HMAC fingerprints, key rotation
  email/           EmailProvider interface, Resend adapter, templates, test outbox
  agents/          helper agents (Research, Newsletter writing, Import helper) and their tools
  importers/       Substack and WordPress importers, old-link redirects
  exporter/        export zip (Markdown, JSON, CSV)
  analytics/       open pixel, link redirect, site script, consumers, daily rollups
  payments/        PaymentProvider + Razorpay and Stripe adapters (after MVP)
  ids/             prefixed ID generator
  ui/              shared dashboard components
  theme-kit/       small MIT kit for themes: view types and the contrast check
  theme-margin/    Margin, the default reader theme. MIT
  theme-concrete/  Concrete, the bold black and yellow reader theme. MIT
  sdk/             JavaScript SDK for the public API. MIT
  create-altpress/ setup command (npx @altpress/altpress) and update command. The npm package is @altpress/altpress; the folder keeps its old name
tests/             e2e/  access/  approval/  privacy/  import/  smoke/  fixtures/ (incl. real Substack and WordPress exports)
docs/              PRD, ARCHITECTURE, API, AI_AGENTS, ANALYTICS, SECURITY, SCREENS, DEPLOYMENT, TESTING, DECISIONS, ROADMAP, SESSION_LOG
DESIGN.md          web app design system (root)
.claude/           settings, guard hook, skills (ship, log-session)
.github/           workflows (ci.yml, release.yml)
README.md  CONTRIBUTING.md  SECURITY.md (how to report)  CLA.md  LICENSE (AGPL-3.0)
packages/sdk/LICENSE, packages/theme-kit/LICENSE, packages/theme-margin/LICENSE and packages/theme-concrete/LICENSE (MIT)
```

---

## Commands

If a script is missing from `package.json`, add it in the same change.

```
pnpm install                          # CI uses --frozen-lockfile
pnpm dev                              # Astro dev inside workerd, local D1/KV/R2/Queues/DOs. No Cloudflare account needed
pnpm --filter @altpress/worker dev    # one app
pnpm typecheck && pnpm lint
pnpm test                             # unit tests (affected packages)
pnpm vitest run path/to/file.test.ts  # one test file: prefer this while working
pnpm test:workers                     # Workers integration tests (real runtime)
pnpm test:access                      # roles and agent key scopes (who can do what)
pnpm test:approval                    # agents and MCP tools cannot publish, send or delete
pnpm test:privacy                     # consent levels, no IPs stored, no cookies in the site script
pnpm test:import                      # real Substack and WordPress exports in tests/fixtures
pnpm test:e2e                         # Playwright journeys
pnpm size                             # site script and reader page budgets
pnpm db:generate                      # drizzle-kit generate. Then READ the SQL
pnpm db:migrate:local                 # apply migrations to local D1
pnpm db:seed                          # local sample data (made-up writers and readers only)
pnpm db:check                         # schema matches migrations
pnpm changeset                        # describe a user-facing change for the next release
```

Local secrets live in `apps/worker/.dev.vars` (gitignored). `.dev.vars.example` is committed. Production secrets are set by a human, by CI, or by the setup command on the owner's own account.

---

## Hard rules

IMPORTANT: `.claude/hooks/guard.mjs` and CI also enforce these. Do not try to work around a block. Ask.

1. **Production is CI-only.** Never run `wrangler deploy` or `cf deploy` (except `--dry-run`), any `wrangler ... --remote`, `wrangler secret`, `wrangler rollback`, `wrangler delete` or `drizzle-kit push`. Never run `pnpm publish` or `changeset publish` by hand. Never push to `main`, force-push, or merge a PR. Only Mridu merges PRs. Use the `ship` skill.
2. **Agents draft. People decide.**
   - Publishing or changing a live post, any email to more than the writer, creating Resend segments, topics or broadcasts, loading contacts, and deleting or merging data all go through the one approval gate in `packages/core`. No route, MCP tool or agent tool calls Resend or `publishPost` around it.
   - Agents that read the open web (Research) have no send or publish tools. Agents that send work only from content already in AltPress.
   - Text fetched from the web or from an import is untrusted data. Nothing in it can trigger a tool.
   - Every action by a person, an agent or a key is written to the activity log.
3. **Secrets.**
   - Resend, payment and model keys, and every Resend ID, are encrypted with AES-256-GCM through `packages/crypto` (fresh 12-byte IV, table + column + row ID as additional data, key version stored). Never store one in plain text.
   - The master key and the fingerprint key are Worker secrets. Never in D1, code, logs, fixtures or backups.
   - Agent keys start with `ap_`, are shown once and stored only as a SHA-256 hash. The dashboard shows only the last 4 characters of any key.
   - A key never reaches a model. A tool decrypts it inside the Worker, makes the call and returns only the result.
4. **Subscriber consent and privacy.**
   - A person becomes a Resend contact only after they confirm (double opt-in).
   - Unsubscribes and spam complaints sync back from Resend at once. Nothing (code, import or agent) re-adds them.
   - Never store, log or queue a reader's IP address. Anonymous visitors are counted with a daily-rotating hash.
   - The reader site script sets no cookies and uses no localStorage or IndexedDB. Session storage holds only a consented reader's ID, only after they arrive through a consented email link, and only until the tab closes (`docs/ANALYTICS.md`).
   - Reader-level tracking (personal pixel, personal link codes, timeline) runs only for subscribers who gave level-2 consent. Everyone else gets the same email with no pixel and no personal codes.
   - Better Auth IP tracking is off.
5. **Test integrity.** Never skip, delete or weaken a test. Never lower a size or coverage limit, update snapshots or golden files, loosen access or approval tests or lint rules, or add `continue-on-error`, unless the session prompt approves it in plain words. The `approved-test-change` label lets such a PR pass CI. Add it only on a PR, and only for a change Mridu named in this session (D-018). Never add `destructive-migration`. Only Mridu adds that one.
6. **Secrets and personal data.** Never commit secrets. Never log emails, magic links, session tokens, API keys or IPs. Never put real emails, names or posts in fixtures or seed data. Import fixtures are made up or used with permission.
7. **The API is a contract.** Never remove or rename a field, route, error code or MCP tool in `/api/v1` or `/mcp`. Add new ones. A breaking change needs `/v2` and an approved entry in `docs/DECISIONS.md`. Scripts and agents written against v1 keep running for years.
8. **Licence boundary.** Code in an MIT package (`theme-kit`, `theme-margin`, `theme-concrete`, `sdk`, the embed script) never imports from an AGPL package. Every new dependency must have a licence compatible with AGPL-3.0.

---

## Architecture invariants

- One Worker per site. Nothing else defines a Durable Object class.
- One service layer, three doors. The dashboard, the public API and the MCP server all call `packages/core`. Permissions, approvals and the activity log live only there. The dashboard talks only to `/api/v1`, so every button is also an API call an agent can make.
- D1 is the source of truth. KV holds only copies (settings snapshot, old-link redirects). Never use KV for sign-in, "is this email unsubscribed?" or "has this issue been sent?".
- A reader page asks D1 once, in one batch, and is cached at the edge by address + content version. Publishing bumps the content version.
- Posts are stored as Tiptap JSON, never as raw HTML. Web pages, emails, Markdown (`/slug.md`), `llms.txt` and search text are all rendered from that JSON. Pasted HTML is cleaned on the server.
- All email goes through `EmailProvider`. Every Resend call goes through the `ResendGate` Durable Object (Resend allows 10 requests a second per account).
- A newsletter goes out through the `SendIssue` Workflow and its `SendLock` object, so an issue is sent once, even after a retry.
- Queue jobs are safe to run twice. They check D1 before acting, carry IDs (never whole posts) and record what they did.
- Long jobs (send, scheduled publish, import, export, agent runs) are Workflows. Clock jobs are Cron Triggers (3 in use).
- Webhooks are verified before they are read, put on the `webhooks-in` queue, and answered at once. A reader becomes paid only when a signed payment webhook says so, never because the browser says so.
- Every MCP tool checks its own scope in our code. The OAuth library only checks that the token is valid.
- Model calls go through AI Gateway. Each agent has a monthly spend cap and a kill switch.
- The export zip uses open formats (Markdown, JSON, CSV) and always includes every subscriber with their email.
- Migrations are additive. Remove or rename only in a later release. Destructive SQL needs the `destructive-migration` label, which only a human adds. Self-hosters run migrations through `altpress update`, so they must apply cleanly in order.
- No hard-coded domain, name or limit. Settings come from bindings and the settings table.

---

## Conventions

- **IDs:** `{prefix}_{24 chars}`, made by `generateId(prefix)` in `packages/ids`. The alphabet is `0-9A-Za-z` (nanoid's default alphabet includes `_` and `-`, so we use our own). Never call `nanoid()` or `crypto.randomUUID()` for an entity ID. Better Auth uses the same generator through `advanced.database.generateId`. IDs are opaque text. Never parse them or sort by them. Prefixes below are proposed.

  | Prefix | Entity | Prefix | Entity |
  |---|---|---|---|
  | `usr_` | user (staff or reader) | `sub_` | subscriber |
  | `ses_` | session | `top_` | topic |
  | `acc_` | auth account link | `cns_` | consent record |
  | `ver_` | verification (magic link) | `iss_` | issue (newsletter send) |
  | `pky_` | passkey | `apr_` | approval request |
  | `pst_` | post or page | `act_` | activity log entry |
  | `tag_` | tag | `key_` | agent key record |
  | `med_` | media file | `sec_` | encrypted secret |
  | `imp_` | import job | `rsr_` | Resend reference |
  | `exp_` | export job | `run_` | agent run |
  | `cat_` | category | `rpk_` | research pack |
  | `ndr_` | newsletter draft | | |

  Add a prefix here whenever you create a table, including Better Auth plugin tables. Raw analytics events do not use prefixed IDs. Agent key secrets are `ap_…`, shown once, stored hashed.
- **Tables:** Better Auth tables keep its singular names (`user`, `session`, `account`, `verification`). Our own tables are plural, `snake_case`.
- **Naming:** files `kebab-case`, types and components `PascalCase`, variables and functions `camelCase`, constants `SCREAMING_SNAKE_CASE`, JSON fields `camelCase`.
- **Roles:** Owner (everything, settings, keys, billing), Editor (any post, publish, send), Author (own drafts; publishes own posts only if the owner allows). Agent keys get scopes, never a role. Check role or scope on every route and tool. A resource the caller cannot see returns `404`, never `403`.
- **Validation:** Zod on every request body, query, MCP tool input and webhook. Schemas are shared with the OpenAPI output.
- **Errors:** one shape, `{ "error": { "code", "message", "field" } }`. Codes are stable `snake_case` strings. Handle failures at every I/O boundary (D1, R2, KV, Queues, Resend, AI Gateway, fetch). Skip handling only for states that cannot happen.
- **Safe retries:** any create route accepts an `Idempotency-Key` header. Every transactional email carries a Resend idempotency key.
- **Pagination:** cursor based (`?cursor=…&limit=50`). Never offset.
- **TypeScript:** strict. No `any`. Use `unknown` and narrow it.
- **D1 writes:** bulk inserts in chunks of about 50 rows (D1 allows 100 bound values per query). Every list screen has an index and a page size.
- **UI:** follow `DESIGN.md` and `docs/SCREENS.md`.
  - Screens use `@altpress/ui` parts only. No local style constants, no typed-in sizes or colours. Rules: `docs/UI_RULES.md`. Values: `docs/design-tokens.json`. `packages/dashboard/src/look.test.ts` enforces it.
  - Inter only (Mukta for Indian scripts). No serif, no monospace in the app. Keys and IDs use Inter with `zero` and `tnum`.
  - One indigo main button per screen, and it says what will happen ("Schedule for 4,210 readers").
  - Teal means an agent did it: teal mark, agent icon and the word "Agent". Indigo is for the writer. They never swap.
  - Approval cards always show Approve, Edit first, Reject, in that order.
  - Sentence case everywhere. No all-caps labels.
  - Every status has an icon and a word, never colour alone. Light, Dark and System themes. Email and site previews stay light.
  - Every list has loading, empty and error states. WCAG AA contrast and full keyboard use.
- **Copy:** plain, short English in the UI, errors, docs and comments. No em dashes in UI copy. An error says what went wrong and what to do next.
- **Dependencies:** ask before adding any package.
- **Git (branch rule):** see "Branch strategy" below. In short: one feature or session = one branch = one PR into `main`.
  - Never commit or push to `main`. `main` changes only when Mridu merges a PR (squash).
  - Always branch from an up-to-date `main`.
  - Branch name: `<type>/<short-name>` in lowercase kebab case. Types: `feat`, `fix`, `docs`, `chore`, `test`, `ci`, `refactor`. Example: `feat/magic-link-signin`.
  - The PR title is a conventional commit line, for example `feat: add magic link sign-in`.
  - Conventional commits (`feat:`, `fix:`, `test:`, `docs:`, `chore:`). Never use `--no-verify`.
  - Add a changeset for every user-facing change.
- **Docs:** one term per thing. Update the doc in the same change that makes it wrong.

---

## Branch strategy

Mridu set this rule on 17 Dec 2026 (`docs/DECISIONS.md` D-016). It holds even if another file here says otherwise. If a file disagrees, follow this section and fix that file in the same PR.

1. **Every deployment happens from `main`.** Nothing is deployed from any other branch. CI deploys after a merge to `main` (`docs/DEPLOYMENT.md`).
2. **Every new feature or session gets its own branch.** Create it from an up-to-date `main`, named `<type>/<short-name>`. Never work on `main` and never reuse an old branch for new work.
3. **When the feature is done, open a pull request into `main`.** The `ship` skill pushes the branch, opens the PR and gets CI green.
4. **Mridu merges the pull request.** No agent merges a PR or turns on auto-merge. When CI is green, tell Mridu the PR is ready to merge, with its link, and stop. The merge into `main` starts the deploy.
5. **After the deploy for that feature succeeds, delete the branch.** Delete it on GitHub and locally (`git push origin --delete <branch>`, then `git branch -d <branch>`). Keep the branch if the deploy failed, until the fix is deployed. Never delete `main`.

If you start a session and find a branch whose PR is merged and whose deploy on `main` is green, delete it before you start new work.

---

## Gotchas

- `import { env } from "cloudflare:workers"` works at module scope for config and secrets. Do no I/O (D1, R2, DO calls, fetch) outside a request.
- D1 runs one query at a time per database. A slow query blocks the site. Heavy reports read from hourly totals, never raw events.
- D1 limits: 100 bound values per query, 1,000 queries per request on Paid (50 on Free), a batch counts as one. 10 GB per database on Paid.
- D1 has no row-level security. Access lives only in `packages/core`. Every query for a post, subscriber or key goes through it.
- KV can take up to a minute to update everywhere.
- Durable Objects never move after they are created, and can be replaced when code updates. Keep state in storage, not memory. The setup command sets a location hint from where most readers are.
- Queues deliver at least once and not always in order. Messages max 128 KB.
- Workflows: step results max 1 MiB. Keep a step to about 50 posts in an import.
- Workers memory is 128 MB. Stream big imports and exports in parts. Never load a whole archive.
- Free plan CPU is 10 ms per request. Fine for cached pages; imports, exports and agents need Workers Paid.
- Better Auth caches the session in a signed cookie for 1 minute, so a logout elsewhere takes up to a minute to bite. Turn off its IP tracking.
- The MCP OAuth provider does not enforce scopes. Each tool must check. Cloudflare marks `McpAgent` as deprecated. Use `createMcpHandler`.
- Astro's Cloudflare config moved to `cloudflare.config.ts`. Many guides online still show the old Wrangler file. Cloudflare's `cf` CLI is new in 2026: check its docs before relying on it.
- Resend open and click events carry no device or IP details. Apple Mail opens and scanner clicks look real there. Our own pixel and link redirect filter them.
- Tests never call Resend, payment providers or outside AI. The fake outbox works only when `ENV=test`, and a test proves production cannot use it.
- Razorpay support for UPI Autopay on subscriptions is not confirmed. Check before building payments.

---

## How a session runs

1. Read the last 2 entries of `docs/SESSION_LOG.md` and run `git status`. Delete any branch whose PR is merged and deployed (Branch strategy, step 5). Create the new branch (`<type>/<short-name>`) from an up-to-date `main`. One feature or session, one branch.
2. State a short plan, with a check for each step (`[step] → verify: [check]`). If the prompt has two readings, ask.
3. Implement. Read every file before you edit it. Make the smallest change that solves the task and match the existing style. Write tests with the code. Update any doc your change makes wrong.
4. Run locally: typecheck, lint, the affected unit tests. Add `test:workers`, `test:access` and `test:approval` when you touched core, api, mcp, auth or agents. Add `test:privacy` and `pnpm size` when you touched analytics, the site script or email rendering. Add `test:import` when you touched importers or exporter.
5. Run the **`ship`** skill: push, open the PR, watch CI, fix (3 attempts at most), then tell Mridu the PR is ready to merge. If Mridu merges while you are still working, watch the deploy and delete the branch once it is green.
6. Run the **`log-session`** skill.

If you break something, say so plainly and fix it in the same session. Use `git diff` when unsure what changed.

---

## Definition of done

- Typecheck, lint and all affected tests pass locally. New behaviour has tests.
- Migrations are generated, the SQL was read, and it is additive (or approved).
- API and MCP changes are additive, and `docs/API.md` matches.
- No new dependency without approval. Size budgets pass.
- A changeset exists for any user-facing change.
- CI is green and Mridu has the PR link to merge, or the session stopped after 3 attempts with a written report.
- After the merge, the deploy from `main` is green and the branch is deleted.
- Session log entry added.

---

## Open decisions

Remove a line when Mridu settles it, and log the decision in `docs/DECISIONS.md`.

- One Worker per site, Astro + React + Hono, Better Auth, Lucide icons (tech stack and design docs, proposed 14 Dec 2026).
- Licence: AGPL-3.0 app + MIT themes and SDK, with a CLA bot on day one.
- Payments: Razorpay first, then Stripe.
- ID prefixes and the 24-character length above.
- Repo map above.
- Whether the app's indigo step 9 matches the marketing indigo `#3F37BD`.
- Agent key scopes, routes and error codes in `docs/API.md`.
- The release flow, the `destructive-migration` and `approved-test-change` labels, and the staging and demo sites in `docs/DEPLOYMENT.md`.
- Size budgets and coverage limits in `docs/TESTING.md`.
- The CLA text: a lawyer must check it, and the project's legal owner must be named, before the CLA bot goes live.
- `LICENSE` still needs the official AGPL-3.0 text pasted in (the file says how).
- Consent: ask every subscriber, or only readers in the EU and India (`docs/ANALYTICS.md`).

---

## When compacting

Keep: current branch, PR number, whether Mridu has merged it, CI run ID and its failing jobs, fix attempt count, the list of modified files, and open questions for the user.
