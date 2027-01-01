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
   **What exists today:** `ci.yml` runs typecheck, lint, unit, Workers, access, approval, privacy and import tests, end-to-end, `pnpm db:check`, the licence check (`scripts/licences.mjs`) and the test-integrity check (`scripts/test-integrity.mjs`). `pnpm size` only prints a notice. Not built yet: the additive-migration check, the upgrade test, `cf build` and `cf deploy --dry-run` in CI (they are run by hand before each PR), and the changeset check (it needs public packages). `deploy-staging.yml` is switched off until a staging site exists.

4. **Mridu merges** (squash) when every required check is green. Branch protection on `main` requires the checks, so a red PR can't merge. A PR with a non-additive migration also needs the `destructive-migration` label. Only Mridu adds `destructive-migration`, never an agent. An agent adds `approved-test-change` only for a change Mridu named in that session (D-018). No agent merges.
5. **Deploy.** The merge to `main` runs `deploy-staging.yml` (see the table below). No other branch is ever deployed.
6. **Delete the branch** once that deploy is green, on GitHub and locally. If the deploy fails, keep the branch until the fix is deployed.
7. **`release.yml`** runs on every push to `main`:
   - If there are changesets, it opens or updates the "Version packages" PR with new version numbers and change notes.
   - When a human merges that PR, it tags the version, writes the GitHub release, and publishes the MIT packages (`@altpress/sdk`, `@altpress/theme-margin`, `@altpress/theme-concrete`) and `@altpress/altpress` to npm. **Built so far (D-063, D-152):** the release tag and GitHub release, and `create-altpress` on npm. It needs the repository secret `NPM_TOKEN` (a human makes it, see "Putting create-altpress on npm" below). The MIT packages are still private, so only `create-altpress` goes to npm. The AltPress version is the version of `packages/create-altpress`. A step named "Tag the release" makes the release `vX.Y.Z` (with generated notes) when that version is not `0.0.0` and has no release yet. The setup and update commands download that tag and read the newest release. The version step runs `scripts/changeset-version.mjs`, because plain `changeset version` stops with an error in this repo (it runs a formatter command that pnpm cannot find). The script accepts only that one known error and deletes the change notes the version step used up.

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
npx @altpress/altpress@latest
```

The setup command, in `packages/create-altpress`:

1. Signs in to Cloudflare.
2. Asks for the site name, the domain, and where most readers are (for the Durable Object location hint).
3. Checks that the Cloudflare account has no database, KV namespace, bucket or Worker with the site's name (a deploy with an old Worker's name would replace it), then creates the D1 database, the R2 bucket and the KV namespace. If a step fails before the first deploy, it removes what it just made, so the command can run again with the same name (D-069).
4. Makes the master key, the fingerprint key and the Better Auth secret. The first deploy uploads them as Worker secrets from a short-lived file in the system temp folder (readable only by the owner). The file is removed when the deploy is done, even after a failure (D-068).
5. Writes `cloudflare.config.ts`.
6. Runs the migrations and deploys with the `cf` CLI.
7. Makes the owner account and saves the first settings: both helper agents start switched off, and the owner turns them on from Agents in the dashboard (D-148).
8. Asks for sample content by saving one setting, `samples.pending`. The Worker adds the samples on the first visit (D-151). See "What a new site starts with" below.
9. Prints the dashboard link and the first sign-in link.

Needs Node 22 or newer and pnpm (`corepack enable`). `--dry-run` shows the steps and changes nothing. `--from <folder>` copies the app from a local copy of the code instead of downloading a release (D-145). The command makes the first owner and prints the first sign-in link, because a new site cannot send email until Resend is connected (D-025).

### What a new site starts with

A new site has 4 sample posts and 1 sample page, so the first visit does not show an empty site: a welcome note, a long read, a post with four pictures, "Issue 1" (a normal post, never emailed) and an About page. They are marked as samples in the database. The first request to the site adds them once, and only if the site has no posts. `altpress update` never adds them to an existing site.

To remove them, press "Remove them" in the banner on Home or Posts, then confirm. It deletes the sample posts, the page, their pictures and any category or tag that only they used. Only the Owner and Editors can do it. Agent keys cannot. It is written to the activity log. Your own posts are never touched. Samples are not in the sitemap, the RSS feed or `llms.txt`, and their pages say `noindex`. They are never emailed, and they are left out of an export unless you tick "Include sample posts".

Free plan works for a small blog. Imports, exports and agents need Workers Paid.

A "Deploy to Cloudflare" button is **not built yet** (D-089). The setup command above stays the way to install. What the Cloudflare docs say, and what blocks the button today:

- The button needs the config file in the repo root. Ours is in `apps/worker`, and the `cf` build finds Astro in the folder it runs from. The root is not an Astro project, so a small root config that points at the app is not enough. The layout would need a real test.
- The button makes the database, bucket and KV on its own, but it does not run migrations.
- `bindings.secret()` makes the `cf` deploy require `MASTER_KEY`, `FINGERPRINT_KEY` and `BETTER_AUTH_SECRET`, and the button's setup page does not ask for secrets in `cf` projects. The first deploy would stop on the missing keys. Leaving the keys out of the config lets it deploy, but then the owner must add the three keys in the Cloudflare dashboard by hand.
- Nothing here was tried on a real account.

---

### Putting @altpress/altpress on npm

The package is ready to publish (D-152): it is public, needs no other AltPress package, and builds itself before it is packed. It is published as `@altpress/altpress`, inside the project's npm org (D-153). The earlier name `create-altpress` is not used. An agent never publishes. The Release workflow publishes when a human merges the "Version packages" PR, and it needs a token that only a human can make:

1. Make an npm account for the project (turn on two-factor sign-in) and sign in.
2. Make an access token that may publish. The package does not exist yet, so the token must be allowed to publish new packages: a classic "Automation" token works, or a granular token with read and write on all packages.
3. On GitHub, open the repository's Settings > Secrets and variables > Actions, and add a repository secret named `NPM_TOKEN` with that token. Never paste it in a chat or a file.
4. Merge this change, then merge the next "Version packages" PR. The step "Run changesets/action" publishes the new version. Check https://www.npmjs.com/package/@altpress/altpress.
5. Try it in an empty folder: `npx @altpress/altpress@latest --dry-run`.

The first version that goes out is the one in the next "Version packages" PR. npm never lets a version be used twice, so a broken release is fixed with a newer version, and `npm deprecate` marks the bad one.

## Updating AltPress (what owners do)

The update command is a second command of the same package as setup (`packages/create-altpress`, D-061). The owner runs it inside the site folder that setup made:

```
npx @altpress/altpress@latest update
```

Add `-- --dry-run` to see the steps and change nothing, or `-- --version 1.2.0` to pick a version. With `--from <folder>` it installs a local copy of the code instead (the same option as setup), even when the version name is the same or older (D-145). (Built and tested with a fake `cf`. Not run against a real Cloudflare account yet, and the package is not published yet.)

1. Checks which version is installed (the file `.altpress-version`, which setup and update write) and which is newest. The same version is "nothing to do". An older version is refused, because the database cannot go back.
2. Shows the change notes of the releases in between (from the GitHub releases), and any step the owner must take.
3. Asks yes or no. Nothing changes before a yes.
4. Downloads the new version into a temporary folder, then replaces the app files in the site folder. `node_modules`, `.git` and `apps/worker/.dev.vars` stay. `apps/worker/cloudflare.config.ts` is written again from the new template with the site's own values (name, address, database, KV and bucket), so new bindings arrive. The old file is kept as `cloudflare.config.ts.old`. Files the owner changed inside the app folder are replaced.
5. Installs the app, applies the database migrations in order, and deploys. The secret keys stay on the Worker and are not sent again. It then checks that the three keys are still there.
6. Writes the new version number last. If any step stops, nothing is marked as done, and running the command again starts from the top. Migrations only add things, so the old code keeps working until the deploy.

This is why migrations must be additive and must apply cleanly in order from any earlier release (CLAUDE.md > Architecture invariants). The upgrade test in CI checks it.

(The repo itself uses pnpm only. `npm create` is the command owners type, not ours.)

---

## First release and first deploy: a guide for the owner

AltPress has never run on a real Cloudflare account. This is how to make the first release and look at the real app. **No agent runs these steps:** an agent never deploys or publishes (CLAUDE.md, hard rule 1). If a step fails, copy the message and ask for a fix. The commands were tested only with a fake `cf`, so expect small fixes on the first real run. Use a Cloudflare account you do not mind testing on.

**Part 1: make the release (about 10 minutes, on GitHub)**

1. Merge every open PR you want in the release. The changesets decide the version. The launch prep PR has a `minor` changeset for the MVP (blog, newsletter, import and export), so the release PR sets the version to `0.2.0` (the first release note is in `.changeset/first-release.md`). The old v0.1.0 is older than the newsletter, so do not install it.
2. After a merge to `main`, the Release workflow runs. It opens a pull request titled "chore: version packages". It holds the version number `0.2.0` and the change notes in `packages/create-altpress/CHANGELOG.md`. Read it, then merge it (squash). If the run fails with "GitHub Actions is not permitted to create or approve pull requests", turn on Settings > Actions > General > Workflow permissions > "Allow GitHub Actions to create and approve pull requests", then re-run the failed run. (This happened on the first release, 21 Dec 2026.)
3. The merge runs the Release workflow again. Its step "Tag the release" makes the tag `v0.2.0` and a GitHub release with generated notes. Look at the Releases page: you should see "AltPress 0.2.0". If you do not, open the Actions tab, open the Release run and read the step that failed.

**Part 2: install it on your Cloudflare account (about 15 minutes, on your computer)**

You need: Node 22 or newer, pnpm (`corepack enable`), a Cloudflare account, and an email address for your owner account. Some features need the Workers Paid plan (imports, exports, agents). The picture resizing uses the Cloudflare Images binding, which can ask for a plan: if the first publish complains about it, copy the message.

1. Get the setup command. Once `@altpress/altpress` is on npm (see below), skip this step and type `npx @altpress/altpress@latest` in an empty folder. Until then, run it from a copy of the code:
   - `git clone https://github.com/Synthetic-Brain-Company/altpress.git altpress-source`
   - `cd altpress-source`
   - `git checkout v0.2.0` (the new release, once Part 1 is done)
   - `pnpm install`
2. Run it. Give it an empty folder for your site, for example `node packages/create-altpress/src/cli.ts ../my-site`. Add `--dry-run` first to see the steps without changing anything.

   **To try the code before there is a release**, use `--from` with the folder you cloned (it must be outside the site folder), for example `node packages/create-altpress/src/cli.ts --from ../altpress-source ../my-site`. Nothing is downloaded. The site then says it is on a version that ends in `-local`. To test a later change, pull it into `altpress-source`, then run the update command from the site folder with the same `--from`.
3. Answer the questions: the name of your publication, your name, your email, where most readers are, and the site address (press Enter to use a free `workers.dev` address). A browser window opens for the Cloudflare sign-in.
4. The command downloads the release (or copies your local folder) into the folder, creates the database, the file bucket and the KV namespace, makes the secret keys, publishes the site, and makes your owner account. At the end it prints the dashboard address and a sign-in link. The link works once and lasts 15 minutes.
5. Open the link. Then follow the setup steps in the dashboard to connect Resend, so the site can send email.

**Part 3: check it**

- Open the dashboard and write a post. Publish it, and open the site address to see it.
- Look at the screens that have no design yet in the Claude Doc: Media, Categories in the post drawer, Team, and Tags and categories. Tell me what to change.
- Try a connected app or an agent key: make a key in Settings, Agent keys, and call `/mcp` or `/api/v1`.
- Later releases: run `altpress update` inside the site folder (see "Updating AltPress").

Never put your Cloudflare token or the secret keys in the chat or in a file in the repo.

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
| `NPM_TOKEN` | Publishes the MIT packages and `@altpress/altpress` (a token of a member of the `@altpress` npm org) |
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
