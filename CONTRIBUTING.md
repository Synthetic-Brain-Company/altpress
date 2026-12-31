# Contributing to AltPress

Thank you for helping. This file says how to propose a change and what we check before it merges.

The full rules are in [CLAUDE.md](CLAUDE.md). They apply to people and to AI agents alike.

## Before you start

- For a small fix (a typo, a clear bug with a test that shows it), open a pull request straight away.
- For anything bigger (a new feature, a new API route, a new agent, a new package), open an issue first and say what you want to change and why. Someone on the team will answer before you spend time on it.
- Read the last 2 entries of [docs/SESSION_LOG.md](docs/SESSION_LOG.md) to see where the work stands.
- Changes to the marketing website go to the website repo, not here.

## Making a change

1. Fork the repo, or make a branch if you have access. Name it `<type>/<short-name>`, for example `feat/magic-link-signin` or `fix/unsubscribe-sync`. Types: `feat`, `fix`, `docs`, `chore`, `test`, `ci`, `refactor`.
2. Run the app with `pnpm install` and `pnpm dev`. Use pnpm only.
3. Make the smallest change that solves the problem, with tests.
4. If you change the database, run `pnpm db:generate` and read the SQL. Migrations add things. They don't remove or rename them.
5. If users will notice the change, run `pnpm changeset` and describe it in plain words.
6. Run the checks in [README.md](README.md#work-on-the-code), plus any listed in [docs/TESTING.md](docs/TESTING.md) for the parts you touched.
7. Open a pull request into `main`. Its title is a conventional commit line, for example `feat: add magic link sign-in`.

Ask before you add a package. Its licence must work with AGPL-3.0. Code in `packages/sdk`, `packages/theme-kit`, `packages/theme-margin` and `packages/theme-concrete` is MIT and must not import from any other AltPress package.

## Rules that are never relaxed

- Agents, keys and MCP tools never publish, send, load contacts or delete without a person. The approval tests prove it.
- Secrets are stored encrypted, and never committed, logged or shown to a model.
- No reader IP addresses are stored, and the reader site sets no cookies.
- Nothing in `/api/v1` or an MCP tool is removed or renamed.
- Tests use made-up people and emails only.

## What happens after you open a pull request

CI runs type checks, lint, unit and Workers tests, the access, approval, privacy and import tests, browser tests, size budgets, a migration check and a dry-run build. A maintainer reviews it. When every check is green and it is approved, a maintainer merges it, and the branch is deleted after its deploy. It reaches owners in the next release.

If a check fails, fix the cause. Please don't skip or weaken a test to make it pass.

## Contributor agreement

**(proposed)** Before your first pull request can merge, you sign the [AltPress Contributor License Agreement](CLA.md). A bot asks you on your first pull request, and you sign by leaving a comment. You sign once, and it covers this repo and the AltPress website repo.

In short, the agreement says that you wrote the change (or have the right to give it), and that the AltPress project may use and license it, including under a different licence later. You keep the copyright in your work. Read the full text before you sign.

## Reporting a bug

Open an issue with your AltPress version, what you did, what you saw and what you expected. Never paste a key, a subscriber's email or a real reader's data in an issue. Use made-up values.

Security problems are different. Don't open a public issue. Follow [SECURITY.md](SECURITY.md).

## Behaviour

Be kind and assume good intent. Criticise work, not people. Maintainers may remove comments or block people who make the space unpleasant for others.
