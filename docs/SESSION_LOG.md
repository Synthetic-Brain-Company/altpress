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

## Session 00: Repo docs written before any code (no branch)

**Date:** 2026-12-15
**Scope:** Write the docs that future people and agents need to work in this repo, in the style of Mridu's Passby repo.
**Done:** `CLAUDE.md`, `AGENTS.md`, `DESIGN.md`, `README.md`, `LICENSE`, `CONTRIBUTING.md`, `CLA.md`, `SECURITY.md`, `.gitignore`, `.claude/` (settings, guard hook, `ship` and `log-session` skills) and `docs/` (PRD, ARCHITECTURE, API, AI_AGENTS, ANALYTICS, SECURITY, SCREENS, DEPLOYMENT, TESTING, DECISIONS, ROADMAP, this log). PRD, ARCHITECTURE, AI_AGENTS, ANALYTICS, SCREENS and `DESIGN.md` are copied from the Claude Docs of 13 to 15 Dec 2026.
**Decisions:** D-001 to D-015 in `docs/DECISIONS.md`. Only D-001, D-002 and D-003 are confirmed by Mridu.
**Checked:** guard hook tested by hand on 12 sample commands and edits: all gave the expected block, ask or pass. No em dashes in any written file. No app code exists, so no other checks ran.
**Not done:** All of Phase 0. Open decisions in `CLAUDE.md`. The CLA needs a lawyer's check.
**Status:** Complete

---
