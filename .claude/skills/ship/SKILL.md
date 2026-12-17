---
name: ship
description: Push the branch's work, open or update the PR, watch GitHub Actions, fix failures (max 3 attempts), then hand the PR to Mridu to merge. After the merge, watch the deploy from main and delete the branch. Use at the end of every coding session.
---

# Ship

The pipeline (proposed, see `docs/DEPLOYMENT.md`): feature branch → PR → CI (`ci.yml`: typecheck, lint, unit, Workers, access, approval, privacy, import, E2E, size, migration check, `cf deploy --dry-run`) → Mridu merges when green → deploy from `main` (staging) → delete the branch → `release.yml` on `main` (Changesets version PR, then tag, GitHub release and package publish). You never merge, deploy or publish by hand. Only Mridu merges (`CLAUDE.md` > Branch strategy).

AltPress has no single production site. Each owner runs their own copy and gets new versions through `altpress update`. So "shipped" means merged, and, for a release, tagged and published by `release.yml`.

## 1. Before pushing

- `git status`: only intended changes. No `.dev.vars`, no secrets, no real emails, no stray screenshots.
- Run locally: `pnpm typecheck`, `pnpm lint`, affected unit tests.
- Add `pnpm test:workers`, `pnpm test:access` and `pnpm test:approval` if you touched core, api, mcp, auth or agents.
- Add `pnpm test:privacy` and `pnpm size` if you touched analytics, the site script or a reader page.
- Add `pnpm test:import` if you touched importers or the exporter.
- If you added a migration: `pnpm db:check`, and read the SQL once more. It must be additive.
- If the change is user-facing: `pnpm changeset`.
- Do not push something that already fails locally.

## 2. Push and open the PR

```
git add -A && git commit -m "<type>: <what changed>"
git push -u origin HEAD
gh pr view --json number,url || gh pr create --fill --base main
```

The PR title is a conventional commit line. Say in the PR body:

- If the migration is not additive. Mridu should not merge it before the `destructive-migration` label is added, and branch protection blocks the merge until then, which only a human adds (proposed). Tell the user.
- If `/api/v1` or an MCP tool changed. List the added fields, routes or tools. A removal or rename is not allowed in `/v1`.
- If you added a dependency, with its licence.

## 3. Watch CI

```
gh run list --branch "$(git branch --show-current)" --limit 1 --json databaseId,status,conclusion
gh run watch <run-id> --exit-status
```

## 4. If a check fails (max 3 fix attempts per session)

1. `gh run view <run-id> --log-failed`. Read the first real error, not the last line.
2. Find the root cause. Reproduce locally with the single failing test (`pnpm vitest run <file>` or `pnpm exec playwright test <file>`).
3. Fix the code. Commit `fix(ci): <cause>`, push, watch again.
4. Count the attempt.

Rules:
- Never skip, delete or weaken a test, lower a size or coverage limit, loosen an access, approval or privacy test, update snapshots or golden fixtures, edit workflow files, or add `continue-on-error` to get green. The guard hook and CI block most of this anyway.
- If the access or approval tests fail, your change probably lets a key or a role do too much. Fix the code. If you think the test is wrong, stop and ask.
- If the migration check fails, generate the migration again with `pnpm db:generate`. Never edit a migration file by hand.
- Re-run a job only once, and only for an infrastructure error (runner timeout, network failure, registry outage). Say so when you do.
- If a test passes only on Playwright's retry, report it as flaky. Don't count it as fixed.

After 3 failed attempts, stop:
- `gh pr comment <number> --body "<failing job, error, what was tried, best hypothesis>"`
- Log the session with **Status: Blocked** and tell the user what's needed.

## 5. Hand the PR to Mridu

When CI is green, stop and tell Mridu: "PR #<number> is ready to merge: <link>". Do not merge it and do not turn on auto-merge.

## 6. After Mridu merges: watch the deploy, then delete the branch

Do this now if Mridu merges while you are still working. Otherwise the next session does it first (`CLAUDE.md` > How a session runs, step 1).

```
gh pr view <number> --json state,mergedAt
gh run list --branch main --workflow deploy-staging.yml --limit 1 --json databaseId,status,conclusion
gh run watch <run-id> --exit-status
```

- **Green:** delete the branch on GitHub and locally, then update `main`:
  ```
  git switch main && git pull --ff-only
  git push origin --delete <branch>
  git branch -d <branch>
  ```
- **Red:** keep the branch. Read `--log-failed`, start a new fix branch from `main`, and run this skill again. Delete both branches once the fix is deployed.

## 7. Watch the release workflow

```
gh run list --branch main --workflow release.yml --limit 1 --json databaseId,status,conclusion
gh run watch <run-id> --exit-status
```

- If there were changesets, the workflow opens or updates the "Version packages" PR. A human merges that PR when they want a release. Tell the user it is waiting.
- If that PR was just merged, the workflow tags the release, writes the GitHub release notes and publishes the MIT packages. Report the version.
- **Red:** do not publish or tag by hand. Pull `--log-failed`, then start a new fix branch and run this skill again.

## 8. Report

Tell the user: PR link and that it waits for Mridu to merge, number of fix attempts, CI result, deploy and branch state if merged, release state, and anything left for them (a label to add, the version PR to merge, a secret to set, a flaky test).
