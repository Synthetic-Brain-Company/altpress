# AltPress tech stack

Repo copy of the Claude Doc "AltPress tech stack" (revision 19), copied on 15 Dec 2026. The pictures stay in the Claude Doc and are named below in italics where they sit. **(proposed)** From now on this file is the master: change it here, in the same PR as the code, and keep the Claude Doc only as history.

This file says what each part of the stack is, how it works and why it was picked. The rules that must always hold are in `CLAUDE.md` > Architecture invariants. If this file and `CLAUDE.md` disagree, `CLAUDE.md` wins.

Lines written as "you" or "I suggest" are notes from the planning stage to Mridu. A choice is settled only when it says Mridu confirmed it, or when it is marked confirmed in `docs/DECISIONS.md`.

---

## The stack on one page

AltPress is one Cloudflare Worker per site. Astro draws the pages, Hono serves the API, D1 holds the data, R2 holds the files and Resend sends the email. Each owner pays Cloudflare and Resend directly, so a small site costs $0 to $5 a month on Cloudflare.

| Layer | What we use | Why, in one line |
|---|---|---|
| Where the code runs | Cloudflare Workers, one Worker per site | Runs only when someone uses the site, so there is no idle server to pay for |
| Reader site and marketing site | Astro 7 | Sends almost no JavaScript to readers; Cloudflare now owns Astro and keeps it MIT |
| Writer dashboard and editor | React, mounted inside Astro at /admin | The editor is an app, not a page, and needs rich code in the browser |
| Editor | Tiptap (open-source parts only) | Saves posts as structured JSON that we turn into web pages, emails and Markdown |
| API | Hono + Zod + OpenAPI, at /api/v1 | Small, made for Workers; one schema checks input and writes the API docs |
| Door for AI agents | MCP server at /mcp, built with Cloudflare's Agents SDK and OAuth provider | Lets Claude and other AI tools connect with a normal sign-in and set powers |
| Sign-in | Better Auth, data in D1 | Open source, runs on Workers, has magic links, passkeys and API keys built in |
| Database | D1 (SQLite) + Drizzle ORM | Free to start, typed queries, migrations kept in the code |
| Files and images | R2 + Cloudflare Images binding | No fee when readers download; pictures resized when asked for |
| Fast lookups | Workers KV | Settings and old-link redirects: read a lot, changed rarely |
| Jobs that must run one at a time | Durable Objects | Newsletter send lock, Resend speed limit, each agent's memory |
| Background work | Queues, Workflows, Cron Triggers | Jobs that retry, long jobs with many steps, and timers |
| Email | Resend (Mridu's choice, 13 Dec 2026) | Newsletters as broadcasts, login links as transactional mail |
| AI | Agents SDK + AI Gateway; Workers AI by default, owner's own Claude or OpenAI key if they want | Cheap default model, plus logs and spending caps in one place |
| Site search | SQLite full-text search (FTS5) inside D1 | Search without another service |
| Analytics | Own counting, no cookies; views go through a Queue into hourly totals in D1 | Owner keeps the data, and the database is not hit on every view |
| Bot and abuse checks | Turnstile + rate limiting | Free human check; limits on login and subscribe |
| Payments (after MVP) | One payments layer: Razorpay first, Stripe second | Stripe takes new Indian accounts by invite only |
| Licence | AGPL-3.0 for the app; MIT for themes and the SDK | Stops closed copies run as a paid service; leaves theme makers free |
| Tooling | TypeScript, pnpm monorepo, Cloudflare's cf CLI, Vitest inside workerd, Playwright, GitHub Actions | Tests run in the same engine as production |

Every request enters the one Worker. Reader pages usually stop at the edge cache; anything that must be correct is read from D1.

The rest of this doc gives what, how and why for each row. Prices and limits were read on Cloudflare's and other vendors' own pages on 14 Dec 2026; links are in Sources.

## Does everything on Cloudflare run at the edge?

Half true. The code runs at the edge. Most of the data does not. A Worker starts in the Cloudflare data centre closest to the person making the request. But a D1 database, a Durable Object and a KV namespace each keep their data in one place, or a few places, and the Worker reaches across the world to get it.

| Product | Does the code run at the edge? | Where the data really lives |
|---|---|---|
| Workers | Yes. By default a Worker runs in the data centre closest to where the request came in. | No data of its own. |
| D1 | The query runs where the database is, not near the reader. | One main copy (the primary) in one place. Optional read-only copies in 6 regions (East and West North America, West and East Europe, Asia-Pacific, Oceania). All writes go to the primary. Copies can be a little out of date. |
| Durable Objects | Each object runs in one data centre. | Created near the first request, or near a location hint. Cloudflare's docs say objects "do not currently change locations after they are created". |
| KV | Reads are served from a cache near the reader. | A few central data centres. A change can take "up to 60 seconds or more" to show in other places. |
| R2 | No. | One bucket in one region. Files can be cached near readers when served through a custom domain. |
| Queues | The consumer is a normal Worker. | Cloudflare's docs do not say where messages are kept. |
| Workflows | Each step is a Worker run. | Cloudflare's overview page does not say where state is kept. |
| Workers AI | The model runs on a Cloudflare GPU server that has it loaded, which may not be the closest one. | Not stored. |

What this means for AltPress:

- **Cache reader pages at the edge.** A reader in Delhi gets a cached page from the nearest data centre in a few milliseconds. Only a cache miss goes to D1. This is the single biggest speed choice.
- **Ask the database once per request.** Each trip from a far Worker to D1 adds delay, so we send all the queries a page needs in one batch (D1 counts a batch as one query).
- **Put the database near the readers.** The setup wizard asks where most readers are and places the D1 primary and the Durable Objects there. For an Indian publication that means Asia-Pacific.
- **Never use KV for things that must be correct at once.** Login sessions, "is this email unsubscribed?" and "has this newsletter been sent?" live in D1 or a Durable Object, not KV.
- **Smart Placement: not in the MVP.** Cloudflare can move a Worker next to its database. But it moves the whole Worker, including cached page reads that should stay near the reader. If the dashboard feels slow from far away, we split it into a second Worker with Smart Placement on. That is a later step, after we measure.

## Runtime and hosting: Workers

**What.** Every AltPress site is one Worker in the owner's own Cloudflare account. The same Worker serves the reader site, the dashboard, the API, the MCP door, login, webhooks, queue jobs and timed jobs. Files for the dashboard (scripts, styles, fonts, icons) are served as Workers static assets.

**How.** Our own entry file sits in front of Astro. It sends `/api/*`, `/mcp`, `/auth/*` and `/webhooks/*` to Hono, and everything else to Astro. The same file exports the queue consumer, the cron handler, the Workflows and the Durable Object classes. Astro's Cloudflare adapter supports this: we point `main` at our file and call Astro's `handle()` inside it.

**Why one Worker.** One thing to deploy, one bill line, one set of logs. A self-hoster runs one command and gets a working site.

**Limits that shape the design** (Workers Paid plan, read 14 Dec 2026):

| Limit | Free | Paid ($5 a month) | What it means for us |
|---|---|---|---|
| CPU time per request | 10 ms | 30 s by default, up to 5 min | Free is fine for cached pages. Imports, exports and AI need Paid. |
| Memory | 128 MB | 128 MB | Big imports are streamed in parts, never loaded whole. |
| Outside calls per request | 50 | 10,000 | Long jobs move to Queues and Workflows. |
| Code size | 64 MiB | 64 MiB | Plenty of room. |
| Cron triggers per account | 5 | 1,000 | We use 3. |

**Plans for owners.** A blog with no newsletter and low traffic can run on Free. Anyone sending a newsletter, importing a big archive or using the agents should be on Workers Paid. It costs $5 a month and includes 10 million requests and 30 million CPU milliseconds.

**How a self-hoster deploys.** `npx @altpress/altpress@latest` runs a setup script. It signs in to Cloudflare, creates the D1 database, R2 bucket, KV namespace, queues and secrets, writes `cloudflare.config.ts`, and deploys with Cloudflare's new `cf` CLI (the tool that is taking over from Wrangler in 2026). Updates are `npx altpress update`: pull the new version, run database migrations, deploy. A "Deploy to Cloudflare" button comes after the MVP.

## Framework: Astro for pages, React for the dashboard, Hono for the API

**What.** Three tools, one build, one Worker.

- **Astro 7** draws every page a reader sees (home, posts, tags, pages, subscribe, RSS, sitemap) and the AltPress marketing site.
- **React**, as one Astro page at `/admin` that loads the whole dashboard in the browser (Astro calls this a client-only island). Inside it, TanStack Router for screens and TanStack Query for data.
- **Hono** handles every JSON route: the API, MCP, sign-in and webhooks.

**How a reader page is made.** Astro runs the page on the server inside the Worker, reads the post from D1 in one batch, and returns plain HTML and CSS. No JavaScript is sent unless a part needs it (the subscribe box, the search box) or the owner has added a Google ID or code on Settings > Site code (D-142). The code is read once with the page and put in the head and body by the reader layout; the content policy for the page is built from the same setting. The HTML is then cached at the edge (see Data).

**How the dashboard works.** The `/admin` page loads one React app. The app talks only to `/api/v1`, the same public API that agents use. So every button in the dashboard is also an API call an agent can make. That is how "every dashboard action can be done by an agent" from the MVP plan becomes true by design, not by extra work.

**Why Astro for pages.**

- It is built for content sites and sends the least JavaScript of the main options, so pages load fast on cheap phones.
- Cloudflare bought the Astro company on 16 Jan 2026 and promised Astro stays open source and MIT-licensed. Astro 6 (10 Mar 2026) runs the real Workers engine (workerd) during development, so D1, KV, Durable Objects and Agents behave the same on a laptop as in production.
- Themes become Astro components. Theme makers write HTML and CSS with a little templating, which is easier than React for most designers.

**Why React for the dashboard.** The editor, the subscriber table and the approval queue are an app, not pages. React has the largest set of ready parts for this, and Tiptap, the editor we pick, has first-class React support.

**Why Hono for the API.** Hono is tiny and made for Workers. With Zod and Hono's OpenAPI helper, one schema per route checks the input, types the code and writes the public API docs.

**Options we looked at and did not pick.**

| Option | Why not |
|---|---|
| Next.js on Workers (through OpenNext) | Works, but it is built around Vercel first, and its size eats into the free plan's 10 ms of CPU time. |
| React Router 7 for everything | Good for the dashboard, but sends more JavaScript to readers than Astro for a blog page. |
| SvelteKit | Fast and small, but fewer ready dashboard parts and fewer people to hire or get contributions from. |
| Hono alone, with JSX | Very light, but no image handling, content tools or island model, so we would rebuild what Astro gives. |

**Editor: Tiptap.** Tiptap is built on ProseMirror. It saves a post as structured JSON, not raw HTML. From that JSON AltPress makes the web page, the email version, Markdown for export and llms.txt, and plain text for search. We use only Tiptap's MIT-licensed open-source extensions and write our own for embeds (YouTube, X), callouts and the paywall line. Pasted HTML is cleaned on the server before saving.

**Look and feel.** Tailwind CSS 4, with the colour, type and spacing values from the two AltPress design system docs turned into CSS variables. Dashboard parts are built on Radix primitives for keyboard and screen-reader support.

## Data: what goes where

D1 is the one place where the truth lives. Everything else is a copy for speed (KV, cache), a file store (R2), or a referee for one job at a time (Durable Objects).

| Data | Stored in | Why there |
|---|---|---|
| Posts, pages, tags, authors, roles | D1 | Needs SQL joins and must always be correct |
| Subscribers, topics, consent, unsubscribes | D1 (Resend keeps a mirror for sending) | The owner's list must be correct the moment it changes |
| Sign-in users, sessions, API keys, agent keys | D1 | A logout or a revoked key must work at once; KV can lag 60 seconds |
| Resend keys and IDs | D1, encrypted with AES-256-GCM (as set in the MVP plan) | Master key is a Worker secret, never in D1 |
| Activity log, approval queue | D1 | Needed for "who did what" and for the human approval step |
| Analytics totals | D1, hourly rows | Raw views pass through a Queue first (see Background work) |
| Site settings snapshot, old-link redirects | KV, copied from D1 | Read on almost every request, changed rarely; a 60-second delay is fine |
| Rendered reader pages | Workers Cache, near each reader | Most requests never touch D1 |
| Images, uploads, export zips, nightly backups | R2 | No fee when readers download |
| Agent memory and chat history | Durable Objects (Agents SDK), with their own SQLite | Each agent run keeps its own state |
| "Is this newsletter already sending?", Resend speed limit | Durable Objects | Only one copy of each object exists, so two workers cannot both send |

### D1 and Drizzle

**How.** One D1 database per site. Tables are written in TypeScript with Drizzle ORM. `drizzle-kit` writes the SQL migration files, and the update command applies them. Queries are typed, so a renamed column breaks the build, not the live site.

**Limits to design around** (read 14 Dec 2026):

- 10 GB per database on Paid (500 MB on Free). Post text is small, so this holds millions of posts. Images and files never go in D1.
- One query at a time per database. Slow queries block others, so every list screen uses an index and a page size.
- 100 values per query. Bulk inserts (imports, CSV uploads) are cut into chunks of about 50 rows.
- 1,000 queries per request on Paid (50 on Free). A batch counts as one.

**Backups.** Two layers. D1 Time Travel can restore the database to any minute in the last 30 days (7 on Free). On top of that, a nightly job exports the whole database to R2, so the owner holds a copy they can download and keep.

**Read copies.** D1 read replication (copies in 6 regions) stays off in the MVP, because cached pages already serve most reads. If a site grows big and global, we turn it on and use D1's Sessions API so a writer always sees their own latest edit.

**Site search.** SQLite full-text search (FTS5) works inside D1. A search table (`post_search`) holds each live post's title, plain text and tags, and is updated when a post goes live, changes while live, is taken down or is deleted. The 5-minute clock repairs it (adds live posts that are missing and removes rows of posts that are not live). No outside search service.

### How reader pages stay fast and fresh

1. A reader asks for a post. The Worker checks the edge cache using the address plus the site's "content version" number.
2. On a hit, the page is returned at once. No database call.
3. On a miss, Astro builds the page from one D1 batch, stores it in the cache, and returns it.
4. When a writer publishes or edits, the content version goes up by one. Old cached pages stop matching and quietly expire.

The content version is a single D1 row. Each Worker keeps it in memory for 5 seconds, so a change shows everywhere within about 5 seconds, and the database sees at most one tiny read per 5 seconds per busy data centre.

### R2 and images

**How.** Original uploads go to R2 under `media/`. Pages ask for pictures through Cloudflare's Images binding, which resizes and converts them (to AVIF or WebP) on request. Astro's Cloudflare adapter uses this binding by default.

**Why.** R2 has no download fees, and 10 GB a month is free. Images gives 5,000 different resized pictures a month free, then $0.50 per 1,000 more. A blog with a few hundred posts stays inside the free amount. If an owner turns Images off, AltPress resizes once at upload time instead.

### KV

KV holds two things: a copy of the site settings, and (planned) the old-link redirect map from imports. Today the redirect map is read from D1 only after the site has answered "not found" (D-098). Both are rewritten from D1 when they change. Astro's own KV sessions are switched off, because Better Auth handles sign-in in D1.

### Durable Objects

Four kinds, all small:

- **SendLock**, one per newsletter issue. It makes sure an issue goes out once, even if a job retries.
- **ResendGate**, one per site. Every call to Resend passes through it, so the whole site stays under Resend's 10 requests a second.
- **Agent objects** from the Agents SDK, one per agent run, holding its memory.
- **LoginLimiter**, one per email address that is under attack. It gives an exact limit where the cheap built-in limiter is only approximate.

## Background work: Queues, Workflows and Cron Triggers

Anything slower than a page load leaves the request and runs in the background. We use three tools, each for one kind of job.

| Tool | Use it for | AltPress jobs |
|---|---|---|
| Queues | Many small jobs that can retry on their own | Sync subscribers to Resend; take in Resend webhooks; count page views; send login and confirm emails |
| Workflows | One long job with many steps that must survive restarts and can wait | Send a newsletter issue; publish at a set time; import from WordPress; build an export zip (the Substack posts import is driven by the browser instead, D-097); a research agent run |
| Cron Triggers | Jobs on a clock | Every 5 minutes: catch any scheduled post that was missed. Every hour: refresh KV copies if they drifted. Every night: back up D1 to R2, check D1 and Resend agree, delete old logs |

### Queues

**How.** Four queues: `resend-sync`, `webhooks-in`, `page-views`, `mail-out`. Each has a dead-letter queue for messages that fail too often, and failures show in the dashboard.

**Rules every job follows.** Queues deliver each message at least once, and not always in order. So every job must be safe to run twice: it checks D1 before acting and records what it did. Messages carry IDs, never whole posts (the size limit is 128 KB).

**Limits** (read 14 Dec 2026): batches of up to 100 messages, up to 100 retries, messages kept up to 14 days on Paid (24 hours on Free), 5,000 messages a second per queue. Paid includes 1 million operations a month, then $0.40 per million.

**Page views without hitting D1 on every view.** Each view adds one small message to `page-views`: the path, the referrer's domain, the country, and a visitor fingerprint made from a hash of IP and browser that changes every day (no cookies). The consumer takes up to 100 views at a time and adds them to hourly total rows in D1 in one batch. At roughly 3 queue operations per view, a million views a month costs well under $1.

### Workflows

**How.** Each long job is a Workflow class. Each step is saved when it finishes, so a crash or deploy resumes from the last finished step instead of starting over. A step can sleep until a date (up to 365 days) or wait for an event, such as "the owner clicked Approve".

**Why not a cron that checks every minute for scheduled posts.** A Workflow that sleeps until 9:00 AM publishes at 9:00 AM, costs nothing while asleep, and does not wake the database every minute. The 5-minute cron is only a safety net.

**Limits** (Paid, read 14 Dec 2026): 10,000 steps per run by default, 30 seconds of CPU per step (up to 5 minutes), 1 MiB per step result, 1 GB of saved state per run. A WordPress import of thousands of posts fits easily: one step per 50 posts.

### How a newsletter issue goes out

1. The writer clicks "Publish and email", or approves an agent's draft. This starts a `SendIssue` Workflow.
2. **Publish.** The post goes live and the content version goes up, so the site updates within about 5 seconds.
3. **Wait for approval, if an agent asked.** The Workflow waits for the Approve event, up to 7 days, then gives up and tells the writer.
4. **Lock.** The issue's SendLock object is asked "may I send?". If the issue has already gone, the run stops here. This is what stops a double send.
5. **Build the email.** The post's JSON becomes email HTML and plain text, with the unsubscribe link from Resend.
6. **Wait for the send time**, if the writer chose one.
7. **Create and send the Resend broadcast** to the "All subscribers" segment and the chosen topic, through the ResendGate object so the 10-a-second limit holds.
8. **Record.** The broadcast ID is saved, encrypted. Resend's delivery, bounce, complaint and click webhooks then arrive through `webhooks-in` and update the issue's stats.

## Email: Resend

**What.** All email goes through the owner's own Resend account, as Mridu decided on 13 Dec 2026. Newsletters go out as Resend broadcasts, which are priced by contacts, not by emails. Login links, confirm-your-email and welcome messages go out as transactional email. The full mapping (contacts, segments, topics, webhooks) is in the AltPress MVP plan and is not repeated here.

**How it plugs in.**

- **One email layer in the code.** All sending goes through an `EmailProvider` interface with a Resend adapter. Resend is the only adapter in the MVP. The interface means Cloudflare's own Email Service, or another sending service, can be added later without touching the rest of the app.
- **Plain HTTPS calls.** Resend's API is called with the Worker's built-in `fetch`, always through the ResendGate object so the account-wide limit of 10 requests a second holds.
- **Two keys, both encrypted in D1.** A full-access key for contacts, topics and broadcasts, and a sending-only key for login mail. Decrypted only inside the Worker at the moment of the call.
- **No double login emails.** Each transactional send carries an idempotency key, so a retried job within 24 hours does not send twice.
- **Webhooks are checked before they are trusted.** Resend signs each webhook call. The Worker checks the signature with the stored signing secret, drops anything that fails, then puts the event on the `webhooks-in` queue and answers Resend at once.
- **Replies from readers (optional).** Cloudflare Email Routing can forward replies sent to the newsletter address into the owner's inbox. The CRM agent later reads them from there.

**Why Resend.** Unlimited broadcasts per contact suits writers who send often, the preference page and topics come ready-made, and delivery reports arrive by webhook. The cost is higher than paying per email for writers who send rarely. The MVP plan has the numbers.

## Sign-in and permissions: Better Auth

**What.** Better Auth, an open-source TypeScript sign-in library, with its data in D1 through the Drizzle adapter. Three kinds of user sign in three ways.

| Who | How they sign in | What they get |
|---|---|---|
| Staff: owner, editor, author | Magic link by email; passkey (Face ID, fingerprint, security key) as the fast second way; Google or GitHub if the owner turns them on | A session cookie for the dashboard |
| Readers: free and paid | Magic link only, no password | A session cookie for paid posts and their settings |
| Agents and scripts | An agent key (for the API) or OAuth (for MCP clients such as Claude) | A token with set powers, never a full login |

**How sessions work.**

- The session lives in a D1 row. The browser holds only a random ID in a cookie marked HttpOnly, Secure and SameSite=Lax, so page scripts cannot read it.
- To save database reads, Better Auth keeps a short signed copy of the session in a second cookie for 1 minute. The cost: a logout from another device takes up to 1 minute to bite. That is acceptable for a blog dashboard.
- Passwords are off by default. Magic links and passkeys mean there is no password to leak. An owner can turn on email and password if they really want it.
- Login links are sent through Resend's transactional email and expire after 15 minutes.

**Roles.** Checked on the server in one place, the service layer, so the dashboard, API and MCP all follow the same rules.

| Action | Owner | Editor | Author | Agent key |
|---|---|---|---|---|
| Write and edit own drafts | Yes | Yes | Yes | If given `drafts:write` |
| Edit anyone's post | Yes | Yes | No | No |
| Publish a post | Yes | Yes | Own posts, if the owner allows | Asks for approval |
| Send a newsletter | Yes | Yes | No | Asks for approval, always |
| See or export subscribers | Yes | See only | No | If given `subscribers:read` |
| Settings, keys, billing | Yes | No | No | No |

**Agent keys.** Made in the dashboard. Each key is shown once, starts with `ap_` so leak scanners can spot it, and is stored only as a SHA-256 hash. Each key has a list of scopes, an optional end date, a "last used" time and a Revoke button. Every action a key takes goes into the activity log with the key's name.

**Stopping bots and guessing.**

- **Turnstile**, Cloudflare's free human check, on the subscribe and login forms.
- **Rate limits.** Cloudflare's built-in rate limiting binding caps login and subscribe calls per IP. Its counts are approximate and kept separately in each data centre, so for repeated attempts on one email address, the LoginLimiter Durable Object gives an exact limit.
- **Forms from other sites are refused.** Every change request must come from the site's own address (checked from the browser's Origin header), on top of the SameSite cookie.

**Why Better Auth.** It runs on Workers (no Node-only parts), has magic links, passkeys, social login and API keys as plugins, and keeps all data in our own D1, not a paid outside service. Auth.js and Lucia were the other options. Lucia is now a learning guide rather than a library, and Auth.js marks its passkey support as experimental and has no API keys.

**Why not Cloudflare Access or Zero Trust.** Those protect company tools for staff. They are not built for a public site's readers, and every self-hoster would need to set them up by hand.

## API and the MCP door for agents

One service layer, three doors. The dashboard, the public API and the MCP server all call the same TypeScript functions (`createDraft`, `publishPost`, `sendIssue` and so on). Permissions, approval and the activity log live in that layer, so no door can skip them.

### The public API

**What.** A JSON API at `/api/v1`, written with Hono. Each route has a Zod schema. From those schemas Hono's OpenAPI helper writes an `openapi.json` file and a docs page at `/api/docs`.

**How.**

- **Resources:** posts, pages, tags, media, subscribers, topics, issues (newsletter sends), approvals, analytics, settings, keys, activity.
- **Sign-in:** a session cookie (dashboard) or `Authorization: Bearer ap_…` (agent key).
- **Safe retries:** any request that creates something accepts an `Idempotency-Key` header. Sending the same key twice returns the first result instead of making a second post.
- **Lists** use cursor paging (`?cursor=…&limit=50`), never page numbers, so they stay fast on big lists.
- **Errors** use one shape everywhere: a code, a plain message and the field that failed.
- **Versioning:** `/v1` stays stable. Breaking changes go to `/v2`.
- **Outgoing webhooks** ("new subscriber", "post published") come after the MVP, signed the same way Resend signs ours.

**Why REST and not GraphQL.** REST is what AI agents, Zapier-style tools and most developers already know. With an OpenAPI file, tools can read the whole API without us writing extra code.

### The MCP server

**What.** An MCP server at `/mcp`, so Claude, ChatGPT and other AI tools can work in AltPress: search posts, write drafts, suggest edits, schedule, and ask for approval to publish or send.

**How.**

- Built with `createMcpHandler` from Cloudflare's Agents SDK. It is stateless: it builds a fresh server for each request, so it needs no Durable Object and no session. (Cloudflare now marks the older `McpAgent` class as deprecated.)
- Uses the Streamable HTTP transport, the current standard for remote MCP servers.
- Sign-in is OAuth, through Cloudflare's `workers-oauth-provider` library. When a writer adds AltPress to Claude, Claude opens AltPress's consent screen. The writer signs in with Better Auth, sees the list of powers asked for, and approves. Claude gets a token limited to those powers.
- The OAuth helper only checks that a token is valid. It does not enforce scopes, so each MCP tool checks its own scope in our code before it runs.
- Each tool has an input schema and an output schema, as Cloudflare's guide asks.
- Tools that publish or send never act at once. They create an approval request and answer "waiting for the owner". The owner approves in the dashboard, and the Workflow carries on.

**Tools in the MVP:** `search_posts`, `get_post`, `create_draft`, `update_draft`, `list_subscribers_count`, `get_stats`, `request_publish`, `request_send`, `list_approvals`.

**Why MCP.** It is the standard way AI assistants plug into apps. Shipping it built-in is what makes AltPress "for the AI agent age" in practice: a writer's own Claude can draft into their site with no glue code.

### Machine-readable site

Every post also exists as clean Markdown at `/post-slug.md`, and the site serves `/llms.txt` listing them, so AI search tools can read and cite the writer correctly.

## AI agents: Agents SDK, AI Gateway and Workers AI

**What.** The first-round helper agents from the AltPress AI agents doc are built with Cloudflare's Agents SDK. Every model call goes through AI Gateway. Cheap, high-volume work runs on Workers AI. Writing that readers will see uses the writer's own Claude, OpenAI or Google key if they add one.

**How an agent is built.**

- **One agent run = one Agent object.** In the Agents SDK each agent is a Durable Object with its own small SQL store, a scheduler and live connections to the browser. The run's notes, sources and chat history stay in that object, so the writer can close the tab and come back.
- **Model calls** use the AI SDK (the open-source `ai` package) with two providers: Workers AI, and the writer's chosen outside provider. Both go through the site's AI Gateway, so there is one place for logs, caching, retries and spending caps.
- **Model choice per job**, as set in the agents doc: `gpt-oss-20b` on Workers AI for summaries, sorting and import clean-up; `gpt-oss-120b` for reports and scoring; the writer's frontier model for anything that will be published under their name. With no outside key, everything falls back to Workers AI.
- **Tools** are plain functions in our service layer: search the web (Tavily, from the agents doc), read a URL, search past posts, create a draft, ask for approval. An agent can only call the tools its role allows.
- **Long runs** (a deep research brief, a full import) run as Workflows, so they survive restarts and can wait for the writer.
- **Past-post search for agents** uses Vectorize with embeddings from Workers AI (`bge-base-en-v1.5`). This comes in the second round; the MVP research agent can use D1 full-text search instead.

**Safety lives in code, not in prompts.**

- Agents write drafts only. Publishing and sending always go to the approval queue, using the same service layer the MCP door uses.
- Keys never reach a model. A tool unlocks the key inside the Worker, makes the call and returns only the result.
- Each agent has a monthly spend cap in AI Gateway and a kill switch in settings.
- Text fetched from the web is marked as untrusted data in the prompt, and nothing in it can call a publish or send tool.

**Cost** (read 14 Dec 2026). Workers AI gives 10,000 Neurons (its unit of work) free each day, then $0.011 per 1,000. Example prices per million tokens: Mistral Small 3.1, $0.351 in and $0.555 out; Llama 3.1 8B, $0.282 in and $0.827 out; the `bge-base` embedding model, $0.067 in. Frontier model costs depend on the writer's own plan with that provider.

**Why this way.** The Agents SDK gives each agent memory, scheduling and live updates without us building them, and it runs in the owner's own Cloudflare account. AI Gateway lets an owner switch models or cap spending without a code change. Bring-your-own-key keeps AltPress out of the business of reselling AI.

## Payments: Razorpay first, Stripe second, one payments layer

**Decision.** Paid subscriptions come right after the MVP. We build one payments layer with two adapters. Razorpay is built first, Stripe second. Each owner connects their own account, and readers' money goes straight to the owner. AltPress takes no cut.

**Why both, and why Razorpay first.**

- Stripe's own help page says Stripe accounts in India are invite-only. An Indian publisher may not be able to open one.
- Razorpay is built for India and offers subscription plans with automatic charges and webhooks. It is also available in Malaysia, Singapore and the United States.
- Stripe is the better default for most of the world: wide country support, hosted Checkout, a ready customer portal for readers to change or cancel, and strong docs. An open-source tool for writers everywhere needs it.
- Building the layer before either adapter means a third provider (for example Paddle or Lemon Squeezy, which handle sales tax for the seller) can be added later without touching the paywall code.

**How.**

- **One interface,** `PaymentProvider`: create a plan, start a checkout, open the reader's billing page, cancel, and read a webhook.
- **Plain HTTPS calls** with the Worker's `fetch`. Stripe's official library supports Workers through its fetch client. For Razorpay we call the REST API directly, so no Node-only code ends up in the Worker.
- **Webhooks are the source of truth.** A reader becomes "paid" only when the provider's signed webhook says the payment succeeded, never when the browser says so. Signatures are checked with Web Crypto (HMAC-SHA256 for Razorpay; Stripe's async checker for Stripe). Events then go through the `webhooks-in` queue.
- **In D1:** a `plans` table (price, period, provider plan ID) and a `memberships` table (reader, plan, status, renews on). The paywall reads only `memberships`, so it does not care which provider the owner uses.
- **Keys** are stored encrypted in D1 the same way as Resend keys.
- **Resend link.** When a reader pays, AltPress adds them to a "Paid" segment in Resend, so paid-only issues reach the right people.

**Open points before building.** Whether Razorpay supports UPI Autopay for these subscriptions (its Subscriptions overview page does not say), and how each owner handles GST or sales tax. AltPress will show the numbers; tax filing stays with the owner.

## Security, secrets and keeping watch

Search and analytics are covered under Data and Background work. This section is about keeping the site and its keys safe.

| Risk | What AltPress does |
|---|---|
| Stolen database copy | Resend, payment and model keys are encrypted with AES-256-GCM. The master key is a Worker secret, never in D1, code or backups. Agent keys are stored only as hashes. |
| A bad post or embed runs scripts on readers | Post HTML is built from Tiptap JSON, never stored raw. Embeds come from an allow-list (YouTube, X, Vimeo, Spotify and a few more). A strict Content Security Policy header blocks other scripts. |
| Forged webhooks | Every Resend and payment webhook is checked against its signing secret before anything is read. |
| Password guessing, sign-up spam | No passwords by default, Turnstile, rate limits, and the LoginLimiter object. |
| Forms posted from other sites | Origin check on every change request, plus SameSite cookies. |
| A tricked AI agent | Drafts only; publish and send go through human approval in code. |
| Losing everything | Time Travel (30 days), nightly copy to R2, and one-click export zip. |
| Who did what | Every change by a person or a key goes into the activity log. |

**Secrets** (master key, fingerprint key, Better Auth secret) are made by the setup command and saved with `cf` as Worker secrets. To change the master key, the owner runs one command; a background job re-encrypts old values with the new key version.

**Keeping watch.** Workers Logs is turned on, so errors and slow requests show in the owner's Cloudflare dashboard. The AltPress dashboard has a small "System health" screen: failed queue messages, failed Workflow steps, Resend bounce and complaint rates, and AI spend this month. Error reporting to an outside service (such as Sentry) is optional and off by default, so no reader data leaves the owner's account unless they choose.

## Licence: AGPL-3.0 for the app, MIT for themes and the SDK

**Decision.** The AltPress app is released under the GNU Affero General Public License v3 (AGPL-3.0). Themes, the JavaScript SDK and the small embed script that sits on other people's sites are released under MIT.

**What AGPL means in plain words.** Anyone can use, change and self-host AltPress for free, for any purpose, including a business. The one rule: if you change AltPress and let people use your changed version over the internet, you must share your changes under the same licence.

**Why AGPL for the app.**

- It stops a big company from taking AltPress, closing it and selling it as a hosted service without giving anything back. That protects a hosted AltPress plan the project may run later.
- Writers who self-host lose nothing. Running your own site, even a commercial one, never forces you to publish anything.
- It is a well-trodden path for this kind of product: Plausible Analytics uses AGPLv3 for its app and MIT for its tracker script, for the same reason.

**Why MIT for themes and the SDK.** Theme makers and developers who build on AltPress should be free to sell their work or keep it closed. Plausible gives the same reason for its MIT tracker: to keep the AGPL's share-alike rule from spreading to sites that include it.

**What we compared.**

| Licence | Who uses it | Good | Bad for AltPress |
|---|---|---|---|
| MIT | Ghost, Astro | Simplest, most company-friendly | Anyone can sell a closed hosted copy |
| GPL v2 | WordPress | Proven for blogs | Running it as a web service does not count as sharing, so a hosted fork can stay closed |
| AGPL v3 | Plausible | Closes the hosted-fork gap | Some large companies avoid AGPL code |
| Business Source / "fair source" | Some startups | Strongest control | Not open source by the usual definition; puts off contributors |

**One step this choice needs.** If the project wants to sell a commercial licence or a hosted version later, AltPress needs the right to relicense outside code it accepts. So contributors sign a short Contributor Licence Agreement (CLA) before their first pull request is merged. Setting this up on day one is much easier than asking past contributors later.

## Tooling: code layout, tests and releases

**Language.** TypeScript everywhere, in strict mode. One language for the Worker, the dashboard, the CLI and themes means one set of types from the database to the screen.

**Code layout.** One GitHub repository, managed with pnpm workspaces.

**Tests.**

- **Unit and integration tests** with Vitest, using Cloudflare's Vitest pool for Workers. Tests run inside workerd with real local D1, KV, R2, Queues and Durable Objects, so a test passes only if the code works on the real engine.
- **End-to-end tests** with Playwright: sign in, write, publish, subscribe, confirm, send a test issue to a Resend test address.
- **Import tests** run real WordPress and Substack export files kept in the repo.

**Code quality.** Biome for formatting and lint (one fast tool instead of ESLint plus Prettier). Renovate keeps libraries up to date.

**CI and releases.** GitHub Actions runs type checks, tests and a dry-run build (`cf build`, `cf deploy --dry-run`) on every pull request. Releases use Changesets for version numbers and change notes. `altpress update` reads those notes and runs migrations in order.

**Local development.** `pnpm dev` runs Astro's dev server inside workerd with local copies of D1, KV, R2 and Queues. No Cloudflare account is needed to start coding.

## Running cost by size

Cloudflare stays near $5 a month even for a large site. Resend's price per contact is the main cost once a list passes 1,000 people. These are my estimates from the listed prices (read 14 Dec 2026), not measured bills.

| Site size | Cloudflare | Resend (from the MVP plan) | Total per month |
|---|---|---|---|
| Hobby: blog, no newsletter, a few thousand views | $0 (Free plan) | $0 | $0 |
| Small: 1,000 subscribers, 20,000 views | $5 (Paid, for CPU headroom on page builds) | $0 | about $5 |
| Medium: 10,000 subscribers, 500,000 views | about $5.20 (extra queue operations for page views) | $80 | about $85 |
| Large: 50,000 subscribers, 5 million views | about $11 (about $5.60 of extra queue operations, small R2 overage) | $250, plus $20 if login emails pass 3,000 a month | about $260 to $280 |

**What the guesses assume.** Most reader views are served from cache at 1 to 2 ms of CPU. Each view costs about 3 queue operations. Images stay under 5,000 different resized pictures a month. AI use is the writer's own and billed by the provider: Workers AI for one active writer is usually under $1 a month.

**Two price notes.** R2 storage rises to $0.0185 per GB-month on 1 Jan 2027, which changes little at these sizes. If page-view counting ever costs too much on a very large site, we can count a sample (for example 1 in 10 views) and scale up.

## Open questions and risks

| Item | Why it matters | What we do |
|---|---|---|
| Cloudflare's `cf` CLI is new in 2026 | The setup and update commands depend on it; its docs say little about creating D1, R2 and queues automatically | Setup script creates resources through the Cloudflare API itself; test on a fresh account before launch |
| Astro adapter config moved to `cloudflare.config.ts` | Guides online still show the old Wrangler file | Pin versions; one config file generated by our setup |
| D1 runs one query at a time per database | A slow report could stall the site | Indexes on every list, page sizes, heavy reports built from hourly totals |
| Resend is the only email adapter | A Resend outage or price change hits every owner | `EmailProvider` interface is ready for a second adapter |
| Durable Objects never move after creation | A badly placed object stays slow | Setup asks for the main readers' region and sets a location hint |
| Lock-in to Cloudflare | AltPress uses many Cloudflare-only products | Export zip in open formats (Markdown, JSON, CSV) so a writer can always leave |
| Razorpay recurring methods for India | UPI Autopay support for subscriptions is not confirmed on its overview page | Check with Razorpay's detailed docs before building payments |
| AGPL needs a CLA | Without it, relicensing for a hosted plan gets hard | Add a CLA bot to the repo on day one |

## Sources

All pages opened 12 to 14 Dec 2026.

Cloudflare

- [Workers limits](https://developers.cloudflare.com/workers/platform/limits/)
- [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/) (Workers, KV, D1, Queues, Durable Objects, Workflows, R2)
- [Workers placement and Smart Placement](https://developers.cloudflare.com/workers/configuration/placement/)
- [D1 limits](https://developers.cloudflare.com/d1/platform/limits/)
- [D1 read replication](https://developers.cloudflare.com/d1/best-practices/read-replication/)
- [D1 SQL statements and FTS5](https://developers.cloudflare.com/d1/sql-api/sql-statements/)
- [Durable Objects data location](https://developers.cloudflare.com/durable-objects/reference/data-location/)
- [How KV works](https://developers.cloudflare.com/kv/concepts/how-kv-works/)
- [How Queues works](https://developers.cloudflare.com/queues/reference/how-queues-works/)
- [Queues limits](https://developers.cloudflare.com/queues/platform/limits/)
- [Workflows overview](https://developers.cloudflare.com/workflows/)
- [Workflows limits](https://developers.cloudflare.com/workflows/reference/limits/)
- [Rate limiting binding](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/)
- [Images pricing](https://developers.cloudflare.com/images/pricing/)
- [Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/)
- [AI Gateway](https://developers.cloudflare.com/ai-gateway/)
- [Agents SDK](https://developers.cloudflare.com/agents/)
- [MCP on Cloudflare](https://developers.cloudflare.com/agents/model-context-protocol/)
- [MCP handler API](https://developers.cloudflare.com/agents/model-context-protocol/apis/handler-api/)
- [Migrating from Wrangler to cf](https://developers.cloudflare.com/cf/wrangler/migrate/)
- [Astro joins Cloudflare](https://blog.cloudflare.com/astro-joins-cloudflare/) (16 Jan 2026)

Frameworks and libraries

- [Astro 6 release](https://astro.build/blog/astro-6) (10 Mar 2026)
- [Astro Cloudflare adapter](https://docs.astro.build/en/guides/integrations-guide/cloudflare/)
- [Better Auth in Astro on Cloudflare Workers](https://flaviocopes.com/better-auth-astro-cloudflare/) (Flavio Copes, 16 Jul 2026)

Payments and licences

- [Stripe: accounts are invite-only in India](https://support.stripe.com/questions/stripe-accounts-are-invite-only-in-india)
- [Razorpay Subscriptions](https://razorpay.com/docs/payments/subscriptions/)
- [Ghost licence (MIT)](https://github.com/TryGhost/Ghost/blob/main/LICENSE)
- [Plausible Analytics licence (AGPLv3, MIT tracker)](https://github.com/plausible/analytics)

Earlier AltPress docs: [AltPress MVP plan](PRD.md) (Resend mapping and costs), [AltPress AI agents](AI_AGENTS.md) (agents, models, tools).

