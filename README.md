# AltPress

An open-source blog and newsletter that writers run on their own Cloudflare account. You own your posts and your subscriber list, it costs a few dollars a month to run, and AI helpers can draft for you but never publish or send without you.

> Your words. Your audience. On your own press.

**Status:** the first version (blog, newsletter, import and export) is built and tested, and ready for its first real install. It has not been tried on a real site by writers yet. To test a change before a release, install from a local copy with `--from` (see [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)). Own analytics (page views, reader timeline) come after the first version. See [docs/ROADMAP.md](docs/ROADMAP.md) for what is done and what is left.

## What it does (MVP, proposed)

- A writing editor, a fast reader site on your own domain, and a default theme.
- A newsletter with double opt-in, sent through your own Resend account.
- Import from Substack and WordPress. Export everything as Markdown, JSON and CSV at any time.
- A public API and an MCP server, so AI tools like Claude can draft in your site with a key you control.
- Two helper agents to start: Newsletter writing and Research. They make drafts. You decide what goes out.

The full list is in [docs/PRD.md](docs/PRD.md).

## Install (once the first release exists)

```
npx @altpress/altpress@latest
```

The setup command signs in to Cloudflare, creates what your site needs on your own account and deploys it. To update later:

```
npx altpress update
```

Details are in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Work on the code

You need Node.js 22 or newer and pnpm 10 or newer. **(proposed versions)** This repo uses pnpm only.

```
pnpm install
pnpm dev
```

`pnpm dev` runs the whole site locally with local copies of the database and storage. No Cloudflare account and no real keys are needed. Copy `apps/worker/.dev.vars.example` to `apps/worker/.dev.vars` and keep the made-up values.

Before you open a pull request:

```
pnpm typecheck && pnpm lint && pnpm test
pnpm test:workers && pnpm test:access && pnpm test:approval
```

All commands are listed in [CLAUDE.md](CLAUDE.md#commands).

## Where things are

| You want to... | Read |
|---|---|
| Know what the MVP includes | [docs/PRD.md](docs/PRD.md) |
| Understand how it fits together on Cloudflare | [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) |
| Use or change the API or MCP tools | [docs/API.md](docs/API.md) |
| Work on the helper agents | [docs/AI_AGENTS.md](docs/AI_AGENTS.md) |
| Work on analytics | [docs/ANALYTICS.md](docs/ANALYTICS.md) |
| Touch sign-in, keys or secrets | [docs/SECURITY.md](docs/SECURITY.md) |
| Change how the dashboard looks | [DESIGN.md](DESIGN.md) and [docs/SCREENS.md](docs/SCREENS.md) |
| Write or run tests | [docs/TESTING.md](docs/TESTING.md) |
| Know why something was chosen | [docs/DECISIONS.md](docs/DECISIONS.md) |
| Know the rules for this repo | [CLAUDE.md](CLAUDE.md) (people and Claude) or [AGENTS.md](AGENTS.md) (other AI agents) |

## Three rules worth knowing first

1. Agents and keys draft. Publishing, sending and deleting always wait for a person.
2. Keys and Resend IDs are stored encrypted. Nothing secret goes in the repo, the logs or a model.
3. The API only grows. Nothing in `/api/v1` or an MCP tool is removed or renamed.

## Contributing

Read [CONTRIBUTING.md](CONTRIBUTING.md). You sign the contributor agreement once, the first time you open a pull request. Found a security problem? Don't open an issue. Follow [SECURITY.md](SECURITY.md).

## Licence

**(proposed)** The AltPress app is under the [GNU Affero General Public License v3.0](LICENSE). In plain words: you can use, change and self-host it for free, for any purpose, including a business. If you change it and let people use your changed version over the internet, you must share your changes under the same licence.

The two reader themes (`packages/theme-margin` and `packages/theme-concrete`) and the JavaScript SDK (`packages/sdk`) are under the MIT licence, so you can build and sell your own themes and tools without sharing them.

The AltPress name and wordmark are not covered by either licence.
