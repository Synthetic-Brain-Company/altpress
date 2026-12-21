# Deployment

How code gets from a branch to a release, and how owners install and update their own copy. Everything in this file is **(proposed)** until the first sessions build it and Mridu agrees.

AltPress is different from a normal web app: there is no one production site. Each owner runs their own copy on their own Cloudflare account. So a "release" is a tagged version that owners install with the setup command and get with the update command.

No person or agent publishes, tags or deploys by hand (CLAUDE.md > Hard rules 1).

---

## The pipeline

```
feature branch → PR → ci.yml → Mridu merges when green → main → deploy to staging → delete the branch → release.yml → "Version packages" PR → human merges → tag, release notes, packages published
```

The branch rule is decided, not proposed (D-016, `CLAUDE.md` > Branch strategy). Every deploy happens from `main`.

1. **Branch.** One feature or session, one branch from `main`, named `<type>/<short-name>`.
2. **PR into `main`.** Opened by the `ship` skill. No auto-merge.
3. **`ci.yml`** runs on every PR:
   - install with `pnpm install --frozen-lockfile`
   - `pnpm typecheck`, `pnpm lint`
   - `pnpm test`, `pnpm test:workers`
   - `pnpm test:access`, `pnpm test:approval`, `pnpm test:privacy`, `pnpm test:import`
   - `pnpm test:e2e`
   - `pnpm size`
   - `pnpm db:check` (schema matches migrations), plus a check that new migrations are additive
   - `cf build` and `cf deploy --dry-run`
   - **upgrade test:** apply every migration from the last release to this branch on a copy of the seed database
   - **licence check:** every dependency's licence works with AGPL-3.0, and MIT packages import no AGPL package
   - **test integrity:** fails if the PR skips or deletes a test, loosens an access, approval or privacy test, lowers a size or coverage limit, or changes a workflow file without the `approved-test-change` label
   - **changeset check:** user-facing changes need a changeset
   **What exists today (Phase 0):** `ci.yml` runs typecheck, lint, unit, Workers, access, approval, privacy and import tests, end-to-end, the licence check (`scripts/licences.mjs`) and the test-integrity check (`scripts/test-integrity.mjs`). `pnpm db:check` and `pnpm size` only print a notice until Phase 1 and Phase 2. Not built yet: the additive-migration check, the upgrade test, `cf build` and `cf deploy --dry-run` (Phase 1), and the changeset check (it needs public packages). `deploy-staging.yml` is switched off until a staging site exists.

4. **Mridu merges** (squash) when every required check is green. Branch protection on `main` requires the checks, so a red PR can't merge. A PR with a non-additive migration also needs the `destructive-migration` label. Only Mridu adds `destructive-migration`, never an agent. An agent adds `approved-test-change` only for a change Mridu named in that session (D-018). No agent merges.
5. **Deploy.** The merge to `main` runs `deploy-staging.yml` (see the table below). No other branch is ever deployed.
6. **Delete the branch** once that deploy is green, on GitHub and locally. If the deploy fails, keep the branch until the fix is deployed.
7. **`release.yml`** runs on every push to `main`:
   - If there are changesets, it opens or updates the "Version packages" PR with new version numbers and change notes.
   - When a human merges that PR, it tags the version, writes the GitHub release, and publishes the MIT packages (`@altpress/sdk`, `@altpress/theme-default`) and `create-altpress` to npm.

---

## Our own demo and test sites

The project keeps two copies of AltPress on its own Cloudflare account (proposed):

| Site | Gets | Why |
|---|---|---|
| Staging | Every merge to `main` (`deploy-staging.yml`) | Catches problems before a release |
| Demo | Every release | What visitors to the marketing site can try |

Each one is deployed by a workflow job with smoke tests after it. If the smoke tests fail, the job rolls back to the previous version and the run goes red. Agents never run `wrangler rollback`.

---

## Installing AltPress (what owners do)

```
npm create altpress@latest
```

The setup command, in `packages/create-altpress`:

1. Signs in to Cloudflare.
2. Asks for the site name, the domain, and where most readers are (for the Durable Object location hint).
3. Creates the D1 database, the R2 bucket, the KV namespace and the queues through the Cloudflare API.
4. Makes the master key, the fingerprint key and the Better Auth secret, and saves them as Worker secrets.
5. Writes `cloudflare.config.ts`.
6. Runs the migrations and deploys with the `cf` CLI.
7. Prints the dashboard link and the first sign-in link.

Needs Node 22 or newer and pnpm (`corepack enable`). `--dry-run` shows the steps and changes nothing. The command makes the first owner and prints the first sign-in link, because a new site cannot send email until Resend is connected (D-025).

Free plan works for a small blog. Imports, exports and agents need Workers Paid.

A "Deploy to Cloudflare" button comes after the MVP.

---

## Updating AltPress (what owners do)

The update command is a second command of the same package as setup (`packages/create-altpress`, D-061). The owner runs it inside the site folder that setup made:

```
npm create altpress@latest update
```

Add `-- --dry-run` to see the steps and change nothing, or `-- --version 1.2.0` to pick a version. (Built and tested with a fake `cf`. Not run against a real Cloudflare account yet, and the package is not published yet.)

1. Checks which version is installed (the file `.altpress-version`, which setup and update write) and which is newest. The same version is "nothing to do". An older version is refused, because the database cannot go back.
2. Shows the change notes of the releases in between (from the GitHub releases), and any step the owner must take.
3. Asks yes or no. Nothing changes before a yes.
4. Downloads the new version into a temporary folder, then replaces the app files in the site folder. `node_modules`, `.git` and `apps/worker/.dev.vars` stay. `apps/worker/cloudflare.config.ts` is written again from the new template with the site's own values (name, address, database, KV and bucket), so new bindings arrive. The old file is kept as `cloudflare.config.ts.old`. Files the owner changed inside the app folder are replaced.
5. Installs the app, applies the database migrations in order, and deploys. The secret keys stay on the Worker and are not sent again. It then checks that the three keys are still there.
6. Writes the new version number last. If any step stops, nothing is marked as done, and running the command again starts from the top. Migrations only add things, so the old code keeps working until the deploy.

This is why migrations must be additive and must apply cleanly in order from any earlier release (CLAUDE.md > Architecture invariants). The upgrade test in CI checks it.

(The repo itself uses pnpm only. `npm create` is the command owners type, not ours.)

---

## Database migrations

1. Change the Drizzle schema in `packages/db`.
2. `pnpm db:generate`. Read the SQL.
3. `pnpm db:migrate:local` and run the tests.
4. Commit the schema and the migration file together. Never edit a migration file by hand after it is generated.

Additive only: new tables, new columns with defaults, new indexes. To remove or rename, add the new thing in one release and remove the old one in a later release. A destructive change needs the `destructive-migration` label from a human.

`drizzle-kit push` is never used. The guard hook blocks it.

---

## Secrets and settings

### In GitHub (set once by a human)

| Name | What it is |
|---|---|
| `CLOUDFLARE_API_TOKEN` | Deploys the staging and demo sites only |
| `CLOUDFLARE_ACCOUNT_ID` | The project's own Cloudflare account |
| `NPM_TOKEN` | Publishes the MIT packages and `create-altpress` |
| `RESEND_TEST_API_KEY` | A Resend test key for the E2E send test. Sends only to Resend's test addresses |

### On an owner's site (made by the setup command)

| Name | What it is |
|---|---|
| `MASTER_KEY` | Encrypts stored secrets (AES-256-GCM) |
| `FINGERPRINT_KEY` | Makes HMAC fingerprints for lookups |
| `BETTER_AUTH_SECRET` | Signs sessions |

Resend, payment and model keys are not Worker secrets. The owner pastes them in the dashboard, and they are stored encrypted in D1.

### Local

`apps/worker/.dev.vars` (gitignored), copied from `apps/worker/.dev.vars.example`. Use made-up test values. Local development needs no Cloudflare account.

---

## Versions

Semantic versions for the app and each package. Changesets decides the number from the changes:

- **patch:** bug fixes, security fixes, copy changes
- **minor:** new features, new API routes or fields, new MCP tools, additive migrations
- **major:** anything an owner must act on. Avoid it. Never a breaking change in `/api/v1`
