# Testing

What each test command checks, where its tests live and the limits it holds the app to. The limits are **(proposed)**. The first session sets them up. After that, only Mridu can loosen one (CLAUDE.md > Hard rules 5).

---

## The commands

| Command | Tool | Checks | Lives in |
|---|---|---|---|
| `pnpm test` | Vitest | Unit tests in each package (affected packages only) | `packages/*/src/**/*.test.ts` |
| `pnpm test:workers` | Vitest + Cloudflare's Workers pool | Integration tests inside workerd with real local D1, KV, R2, Queues, Durable Objects and Workflows | `apps/worker/test/` |
| `pnpm test:access` | Vitest + Workers pool | Every route and MCP tool, called by every role and scope | `tests/access/` |
| `pnpm test:approval` | Vitest + Workers pool | No key, scope, agent or MCP tool can publish, send, load contacts or delete without a person | `tests/approval/` |
| `pnpm test:privacy` | Vitest + Playwright | Consent levels, no IPs stored, no cookies or storage in the site script | `tests/privacy/` |
| `pnpm test:import` | Vitest + Workers pool | Real Substack and WordPress export files import correctly, and the export zip has everything | `tests/import/` |
| `pnpm test:e2e` | Playwright + axe-core | Journeys through the dashboard and reader site | `tests/e2e/` |
| `pnpm size` | size-limit | Script and page budgets | `.size-limit.json` |
| `pnpm db:check` | drizzle-kit | The schema matches the migrations | `packages/db` |

The Workers pool comes from `@cloudflare/vitest-plugin` (D-017). Until the first bundles exist (Phase 2), `pnpm size` only prints a notice, and `.size-limit.json` is added then with the budgets below. Until later phases add their tests, `pnpm test:privacy`, `pnpm test:import` and `pnpm test:e2e` pass with no tests.

Run the one test file you are working on while you work (`pnpm vitest run <file>` or `pnpm exec playwright test <file>`). Run the full set before you ship.

---

## Rules for every test

- **Tests never call outside services.** No Resend, no payment provider, no outside AI, no web fetch. Use the fakes in `packages/email` (the test outbox), `packages/payments` and `packages/agents`.
- **The fakes work only when `ENV=test`.** A test proves the production build can't use the test outbox.
- **Made-up data only.** Fixtures and seed data use made-up names and emails at `example.com` and `example.org`. Never a real person, a real email or a real post. Import fixtures are made up, or used with written permission and noted in `tests/fixtures/README.md`.
- **Real runtime.** Anything that touches D1, R2, KV, Queues, Durable Objects or Workflows runs in the Workers pool, not with mocks of those products.
- **Twice is fine.** Queue jobs and Workflow steps have a test that runs them twice and checks nothing happens twice.
- **Never** `.skip`, `.only`, `.todo`, `xit`, or a weaker assertion to get green. The guard hook blocks most of this.

---

## The access tests (`pnpm test:access`)

One table, in `tests/access/matrix.ts`, lists every route and MCP tool with who may call it: Owner, Editor, Author, each scope, no sign-in. The test calls each one as each caller and checks the answer is allowed or `403 not_allowed`.

- A new route or tool fails the test until it is in the table.
- The table matches `docs/API.md`. If they differ, one of them is wrong.

---

## The approval tests (`pnpm test:approval`)

For each action behind the approval gate (publish or change a live post, send an issue, create Resend segments, topics or broadcasts, load contacts, delete or merge data), the tests check that:

- a key with every scope gets `202` with an approval request, and nothing happens,
- every MCP tool that asks gets "waiting for the owner", and nothing happens,
- every helper agent's tools have no way to do it at all,
- the test outbox stays empty and D1 is unchanged until a person approves,
- after Approve, it happens once. After Reject, it never happens,
- every step is in the activity log.

A failing approval test means the change lets software act without a person. Fix the code. Never the test.

---

## The privacy tests (`pnpm test:privacy`)

**Status (31 Dec 2026):** `tests/privacy/` does not exist yet, so this command passes with no files. Some of these rules are tested inside `apps/worker/test` (for example `consent.test.ts`), but not as one suite. The site script does not exist yet either (D-141).

- The reader site sets no cookies and writes nothing to localStorage or IndexedDB. Session storage is used only after a consented email link.
- No D1 table, queue message or log line holds an IP address. The test sends requests with a known IP and searches everything for it.
- A subscriber without level-2 consent gets an email with no pixel and no personal link codes.
- Withdrawing consent stops reader-level tracking at once.
- Unsubscribed and complained addresses can't be re-added by a form, an import or an agent.

---

## The import tests (`pnpm test:import`)

Real export files in `tests/fixtures/`: a Substack export zip and a WordPress WXR file, each with posts, images, paid posts, and subscribers (made-up emails). The tests check that:

- every post, image, tag and author comes across,
- old links get redirects,
- subscribers come in as not yet confirmed until the owner approves loading them,
- unsubscribed people stay unsubscribed,
- a big archive is read in parts, never all at once (Workers memory is 128 MB),
- an export of the result has every post and every subscriber with their email.

---

## End-to-end journeys (`pnpm test:e2e`)

**Status (31 Dec 2026):** none of these are written. `tests/e2e/` does not exist, and the CI job passes with no tests.

Each one runs in light and dark, at a phone width and a desktop width, with axe-core on every screen:

1. Owner signs in with a magic link (read from the test outbox).
2. Writes a post with an image, previews it, publishes it.
3. A reader subscribes, confirms, and sees the post.
4. Owner sends the post as an issue to the test outbox.
5. An agent key makes a draft and asks to publish. Owner sees the approval card and approves.
6. Owner imports a Substack file and exports a zip.
7. Keyboard only: the steps above work without a mouse.

---

## Budgets (`pnpm size`)

| What | Budget (proposed) |
|---|---|
| Reader site script (analytics) | 2 KB gzipped |
| Reader page, default theme, JavaScript | 10 KB gzipped |
| Reader page, total weight without images | 80 KB |
| Dashboard first load, JavaScript | 250 KB gzipped |
| Worker bundle | 3 MB gzipped (under the Workers Paid limit) |

A PR that goes over a budget fails. Make it smaller. Raising a budget needs Mridu's approval and an entry in `docs/DECISIONS.md`.

---

## Coverage

`packages/core`, `packages/auth`, `packages/crypto` and `packages/email` keep at least 90% line coverage. Other packages at least 70% (proposed). Coverage never goes down in a PR.

`pnpm test:coverage` enforces the limit for `packages/crypto` and `packages/email`. `packages/core` and `packages/auth` are tested inside workerd, where the coverage tool cannot measure them yet, so their limit is checked by hand until it can (D-022).
