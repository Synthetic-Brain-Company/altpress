# AGENTS.md

This file is for AI coding agents that are not Claude Code (Codex, Cursor, Gemini and others). Claude Code reads `CLAUDE.md` directly.

**`CLAUDE.md` is the master instruction file for every agent.** Read it fully before you do anything. If this file and `CLAUDE.md` disagree, `CLAUDE.md` wins.

Do not confuse this file with `docs/AI_AGENTS.md`. That one is about the AI helper agents inside the AltPress product.

## What this project is

AltPress is an open-source, self-hosted blog and newsletter for writers. Each owner runs one copy as one Cloudflare Worker on their own account (D1, R2, KV, Durable Objects, Queues, Workflows). Astro draws reader pages, a React dashboard lives at `/admin`, and Hono serves `/api/v1` and an MCP server at `/mcp`. Email goes through the owner's own Resend account. Helper agents write drafts. A person approves anything that publishes, sends or deletes.

## The rules in short

1. Think before coding. State assumptions. Ask when unclear.
2. Simplicity first. Write the minimum code. Nothing speculative.
3. Surgical changes. Touch only what the task needs. Clean up only your own mess.
4. Goal-driven execution. Define a check for each step. Loop until it passes.
5. Production is CI-only. Never deploy, publish a package, merge, roll back or set secrets by hand.
6. Branches: every feature or session gets its own branch from `main` and ends in a PR into `main`. Only Mridu merges. Deploys happen only from `main`. Delete the branch after its deploy is green. Full rule: `CLAUDE.md` > Branch strategy.
7. Never skip or weaken a test.
8. Agents draft, people decide. Publish, send and delete go through the approval gate in `packages/core`. Nothing goes around it.
9. Resend, payment and model keys are encrypted through `packages/crypto`. Never store, log or show one in plain text.
10. No reader IPs, no cookies in the site script, no personal tracking without the subscriber's consent.
11. Never remove or rename anything in `/api/v1` or `/mcp`. Add only.
12. Use `pnpm`. Use `generateId(prefix)` for IDs. Ask before adding a dependency.
13. Plain, short English in docs, comments and UI text.

## Where things are

| Need | File |
|---|---|
| Full rules, stack, commands, ID table | `CLAUDE.md` |
| Product scope | `docs/PRD.md` |
| Design of the system | `docs/ARCHITECTURE.md` |
| HTTP API and MCP contract | `docs/API.md` |
| Helper agents and guardrails | `docs/AI_AGENTS.md` |
| Tracking and consent | `docs/ANALYTICS.md` |
| Secrets, encryption, auth | `docs/SECURITY.md` |
| Design system and screens | `DESIGN.md`, `docs/SCREENS.md` |
| CI/CD, releases, self-hosting | `docs/DEPLOYMENT.md` |
| Tests | `docs/TESTING.md` |
| Past decisions | `docs/DECISIONS.md` |
| Plan and phases | `docs/ROADMAP.md` |
| What happened in past sessions | `docs/SESSION_LOG.md` |

## Your session

Follow "How a session runs" and "Definition of done" in `CLAUDE.md`. End by adding an entry to `docs/SESSION_LOG.md`.
