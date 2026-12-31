# AltPress AI agents

Repo copy of the Claude Doc "AltPress AI agents" (revision 18), copied on 15 Dec 2026. The pictures stay in the Claude Doc and are named below in italics where they sit. **(proposed)** From now on this file is the master: change it here, in the same PR as the code, and keep the Claude Doc only as history.

This file is about the AI agents inside the product (Research, Newsletter writing, Import helper and the later ones). It is not about AI coding agents working on this repo: those start at `AGENTS.md`. Only agents marked MVP ship in the first version.

Lines written as "you" or "I suggest" are notes from the planning stage to Mridu. A choice is settled only when it says Mridu confirmed it, or when it is marked confirmed in `docs/DECISIONS.md`.

---

AltPress needs 9 AI agents, and 3 of them belong in the MVP: Research, Newsletter writing and Import helper. Every agent runs on Cloudflare, writes drafts only, and waits for a person's yes before anything is published, emailed or sent to a stranger.

An "agent" here means a small AI worker with one job, its own memory, and a fixed list of tools it may use. The writer is always the boss: agents suggest, the writer decides.

| # | Agent | One-line job | Phase |
|---|---|---|---|
| 1 | Research | Finds and sums up sources, news and data for a story | MVP |
| 2 | Newsletter writing | Turns posts and notes into a newsletter draft with subject lines | MVP |
| 3 | Editing and fact-check | Checks grammar, style, claims, links and numbers | Phase 2 |
| 4 | SEO | Makes posts easy to find on Google and AI search | Phase 2 |
| 5 | Social repurposing | Turns a post into X, LinkedIn, Bluesky, Threads and Instagram drafts | Phase 2 |
| 6 | Subscriber growth and analytics | Reads opens, clicks, signups and tells the writer what works | Phase 2 |
| 7 | Sales and marketing | Finds sponsors and drafts pitches for ad slots | Phase 3 |
| 8 | CRM | Keeps track of sponsors, sources and deals in one place | Phase 3 |
| 9 | Import helper | Moves posts and subscribers in from WordPress, Substack, Ghost | MVP |

The Import helper is in the MVP because the MVP plan already promises WordPress and Substack import, and an agent makes messy imports much safer. Prices in this doc were checked on each company's own site on 13 Dec 2026, unless a line says otherwise.

## How every agent is built

All 9 agents share one recipe, so we build the base once and each new agent is mostly a prompt, a tool list and a few screens. The base runs on Cloudflare's Workers Paid plan ($5 a month), which covers all the pieces below at small-site scale.

| Piece | What it is, in plain words | What agents use it for |
|---|---|---|
| Agents SDK (`agents` npm package) | Cloudflare's kit for building agents. Each agent is a long-lived object with its own small database | One "agent object" per writer per agent type, holding its memory, settings and chat history |
| Durable Objects | The engine under the Agents SDK: a tiny always-there server with its own SQLite storage | Keeps each agent's state safe between runs |
| Workflows | Multi-step jobs that retry a step if it fails and can pause for days | Long jobs: "research, draft, wait for the writer's yes, then schedule" |
| Queues | A waiting line for jobs | Sending 1,000s of Resend calls, imports, social posts without overload |
| Cron Triggers | Timers ("every morning at 7") | Daily news scan, weekly growth report, sponsor follow-up reminders |
| Workers AI | AI models that run on Cloudflare itself | Cheap jobs: tagging, short summaries, embeddings |
| AI Gateway | One door for every AI call | Logs, caching, spending limits, switching models without code changes |
| Vectorize | A search index that finds text by meaning, not exact words | Search the writer's past posts, notes and sources |
| D1 | Cloudflare's SQL database | Posts, subscribers, agent tasks, approvals, encrypted secrets |
| R2 | File storage | Images, PDFs, imports, exports, saved web pages |
| KV | A fast key-value store | Settings, cached API answers, rate-limit counters |
| Browser Rendering | A real Chrome browser run by code | Reading pages that need JavaScript, taking screenshots |
| Email Routing + Email Workers | Receives email sent to your domain and hands it to code | Sponsor replies and tips land in the CRM agent |

### The same 5 parts in every agent

1. **Job card.** What the agent does, in one paragraph, stored as its system prompt.
2. **Tool list.** The exact APIs it may call. Anything not on the list is blocked.
3. **Memory.** Its own SQLite store (Durable Object) plus shared search over the writer's work (Vectorize).
4. **Approval gate.** A list of actions that stop and wait for a person (publish, email, post, send to a stranger, spend money).
5. **Budget.** A monthly cap in dollars and a cap on calls per day, enforced through AI Gateway and KV counters.

### Which AI models to use

AltPress should let the writer bring their own model key (Anthropic, OpenAI, Google) and use Workers AI for the cheap, high-volume jobs. All calls go through AI Gateway so cost and logs sit in one place.

| Job type | Default model | Why |
|---|---|---|
| Writing, editing, judging facts | Writer's own frontier model (for example Claude Sonnet or GPT class) via AI Gateway | Best quality for words readers see |
| Short summaries, tagging, sorting | `@cf/openai/gpt-oss-20b` or `@cf/qwen/qwen3-30b-a3b-fp8` on Workers AI | `gpt-oss-20b`: $0.20 per million input tokens and $0.30 per million output tokens (28 Dec 2026) |
| Longer reasoning on a budget | `@cf/openai/gpt-oss-120b` on Workers AI | $0.35 in / $0.75 out per million tokens |
| Embeddings (search by meaning) | `@cf/baai/bge-m3` on Workers AI | $0.012 per million tokens, works in Hindi and other languages |

Workers AI gives 10,000 free "Neurons" (its unit of AI work) a day, then $0.011 per 1,000 Neurons ([Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/)).

## Agent 1: Research (MVP)

The Research agent saves the writer hours per story: it finds sources, reads them, and hands back a short "research pack" where every fact has a link. It only reads; it never publishes or contacts anyone.

**Who uses it and when.** A writer starting a story ("what's the real story behind the new UPI fee rule?"), or each morning to watch a beat (topics the writer follows).

**Inputs.** A question or topic, optional links or PDFs the writer drops in, the writer's beats list, and how deep to go (quick, normal, deep).

**Outputs.**

- A research pack: summary, key facts with source links, timeline, numbers table, quotes, open questions, and "claims I could not confirm".
- Saved copies of every page it read (in R2), so links never die.
- A daily "beat brief" of new stories on the writer's topics.

**Alone vs needs a yes.**

| May do alone | Needs a person's yes |
|---|---|
| Search, read public pages, save copies, summarise | Anything behind a login or paywall (the writer gives their own access) |
| Run the daily beat scan | Spending above the monthly research budget |
| Add sources to the writer's private library | Sharing a research pack outside the newsroom |

### How to build it

1. **Agent object** (Agents SDK): one per writer, holds the beats list, past questions and source library.
2. **Workflow "research job"**: plan sub-questions → search → fetch pages → save to R2 → split into chunks and embed with `bge-m3` into Vectorize → write the pack with citations → save pack in D1. Each step retries on its own if an API fails.
3. **Cron Trigger** at 6 AM in the writer's time zone for the beat scan, reading RSS feeds and a news API.
4. **Queues** to fetch many pages in parallel without hitting rate limits.
5. **Models**: writer's frontier model for planning and the final pack; `gpt-oss-20b` on Workers AI for page summaries and sorting, which is most of the token volume.
6. **Rule in code**: no fact goes in the pack without a saved source. Unsourced items go in "could not confirm".

Built so far (D-113): the run is one request, not a Workflow yet. A person asks a question, one Exa search returns up to 6 pages with their text, the model on Workers AI writes the pack from only those pages, and the pack (summary, facts with source numbers, claims it could not confirm, sources) is saved in D1. A fact with no source is moved to "could not confirm" by code. Not built: saved copies in R2, Vectorize, sub-questions, the beat scan, deep levels, RSS and Browser Rendering, a screen, Tavily and the other search services.

### Outside tools and APIs

| Tool | Used for | Login type | Free tier | Paid price | Limits to know |
|---|---|---|---|---|---|
| [Tavily](https://docs.tavily.com/documentation/api-credits.md) (default search) | Web search built for AI agents, returns clean text | API key | 1,000 credits a month | $0.008 a credit pay-as-you-go; $30/mo for 4,000 | Basic search 1 credit, advanced 2; extract 1 credit per 5 pages |
| [Exa](https://exa.ai/docs/reference/pricing.md) (deep search option) | Search by meaning, finds niche sources and research | API key | $10 credit each month | $4 to $7 per 1,000 searches; deep search $12 to $15 | Each page's text costs $1 per 1,000 pages |
| [Brave Search API](https://brave.com/search/api) (backup) | Plain web results from an independent index | API key | $5 credit a month | $5 per 1,000 searches | 50 searches a second |
| [Firecrawl](https://docs.firecrawl.dev/billing.md) (optional) | Turns messy pages into clean text; handles hard sites | API key | 1,000 credits a month | Bought in $5 blocks | 1 credit a page; free plan stops at 0 credits |
| Cloudflare Browser Rendering | Our own page reader (`/markdown` endpoint), so we depend less on Firecrawl | Cloudflare account | 10 browser minutes a day | 10 hours a month on Workers Paid, then $0.09 an hour | 10 browsers at once on Paid |
| [GNews](https://gnews.io) | News headlines by topic and country for the beat scan | API key | 100 calls a day, not for commercial use | From €49.99/mo for 1,000 calls a day | Free tier can't be used in a paid product |
| [NewsAPI.org](https://newsapi.org/pricing) | Same job as GNews | API key | 100 calls a day, test only, 24-hour delay | $449/mo | Too costly for most writers; GNews or RSS is better |
| RSS feeds | Free news from outlets the writer picks | None | Free | Free | Depends on each site |

The writer picks which keys to add. With no paid keys at all, the agent still works using RSS plus Browser Rendering on links the writer gives it. Tavily is the default because its free 1,000 credits cover about 30 research jobs a month.

**Cost for one active writer** (about 40 research jobs a month): Tavily around $5 to $10, Workers AI under $1, frontier-model tokens around $3 to $8. Estimate, not measured.

## Agent 2: Newsletter writing (MVP)

The Newsletter agent turns the writer's posts, notes and research packs into a ready-to-check newsletter draft, with subject lines, preview text and the right audience picked. It can never press send: the writer approves every issue.

**Who uses it and when.** A writer before each issue ("turn this week's 3 posts into Sunday's letter"), or a newsroom editor building a daily digest.

**Inputs.** Chosen posts or notes, the writer's voice guide and 3 to 5 past issues (to copy their tone), the newsletter template, and the target segment and topic (Resend IDs stored in D1).

**Outputs.**

- One newsletter draft in AltPress: HTML and plain-text versions, 5 subject lines, 3 preview-text options, and a suggested send time.
- A test email to the writer's own inbox.
- After the writer approves: a Resend Broadcast, scheduled to the chosen segment and topic.

**Alone vs needs a yes.**

| May do alone | Needs a person's yes |
|---|---|
| Write and rewrite drafts, pick images, suggest subject lines | Creating the real Resend Broadcast with `send: true` |
| Send a test to the writer's own address | Choosing or changing the segment or topic it goes to |
| Check links and image sizes | Any send to more than the writer |
| Read open and click stats from past issues | Creating a new segment or topic in Resend |

### How to build it

1. **Agent object** per publication: stores the voice guide, template, and a short memory of what worked (subject lines with best open rates).
2. **Draft step**: pull chosen posts from D1, search past issues in Vectorize for tone, write with the frontier model, render to email HTML (React Email or MJML templates) and plain text.
3. **Checks step**: every link returns 200, images are under 1 MB and stored in R2 behind a CDN link, no broken personal-data placeholders (Resend supports `{{{FIRST_NAME}}}`-style contact properties).
4. **Approval step** (Workflow `waitForEvent`): the Workflow pauses until the writer clicks Approve in AltPress. Edits by the writer are saved as the final version.
5. **Send step**: Workflow calls Resend `POST /broadcasts` with `segment_id`, `topic_id`, `from`, `subject`, `html`, `text`, `send: true` and `scheduled_at`. An idempotency key (`broadcast/<issue-id>`) stops double sends if a step retries.
6. **Learn step**: Resend webhooks (`email.opened`, `email.clicked`, `email.bounced`, `email.complained`) land in a Worker, are checked by their signature, and stored in D1 for the Growth agent and for next time.
7. **Models**: frontier model for writing; `gpt-oss-20b` for subject-line scoring and short blurbs.

Built so far (D-117): the draft step only. A person picks 1 to 5 posts and an optional note. One call to the model on Workers AI (no key, no web) writes the intro, a blurb for each post, an outro, 5 subject lines and 3 preview texts. It reads the picked posts and the last 2 sent letters (for tone). The letter is saved as a draft post marked "Agent draft", and the suggested lines are kept next to it. Links in the letter are made by code. Not built: the voice guide, Vectorize, the checks step, the test email, the Workflow with an approval step, the send step, the learn step, a screen, picking research packs, images and the suggested send time.

### Outside tools and APIs

| Tool | Used for | Login type | Free tier | Paid price | Limits to know |
|---|---|---|---|---|---|
| [Resend Broadcasts](https://resend.com/docs/api-reference/broadcasts/create-broadcast.md) | Sending the newsletter to a segment, scoped by topic | API key (stored encrypted in D1) | 1,000 contacts, 3 segments | Pro marketing $40/mo for 5,000 contacts up to $650/mo for 150,000; sends not capped by volume | Broadcasts only go to existing Resend contacts; default API limit 10 requests a second |
| Resend Contacts, Segments, Topics | Who gets which letter; subscribers manage topics on Resend's unsubscribe page | Same key | Included | Included | A topic's default (opt-in or opt-out) can't be changed after it is made |
| Resend transactional email | Test sends, welcome and confirm-your-email messages | Same key | 3,000 emails a month, 100 a day | $20/mo for 50,000 | Separate quota from marketing |
| Resend webhooks | Opens, clicks, bounces, complaints, unsubscribes back to AltPress | Signed requests (`svix-` headers) | Included | Included | Must check the signature on every call |
| [Unsplash API](https://unsplash.com/documentation) (optional) | Free header images | Access key | 50 calls an hour (demo) | Free; 1,000 calls an hour once approved | Must credit the photographer and use Unsplash's own image link |

Resend prices are from [Resend pricing](https://resend.com/pricing.md). The MVP plan doc covers how AltPress syncs subscribers with Resend contacts; this agent only reads those IDs from D1 and never stores keys in its own memory.

## Agent 3: Editing and fact-check (Phase 2)

The Editing agent is a second pair of eyes before anything goes out: it marks grammar slips, style breaks, shaky claims, wrong numbers and dead links. It only leaves comments in the draft; it never changes the writer's words without them accepting each change.

**Who uses it and when.** Every writer, right before Publish or Send. Newsrooms can make it a required step.

**Inputs.** The draft, the publication's style guide (for example "use Rs, not INR"), and the research pack if there is one.

**Outputs.**

- Inline comments, each with a suggested fix the writer can accept in one click.
- A claims list: every factual claim in the draft, marked Supported (with source), Unclear, or Contradicted (with source).
- A link and number report: dead links, numbers that don't match the source, dates that don't add up.

**Alone vs needs a yes.** It may read, comment and check sources alone. Every change to the text needs the writer to accept it. It can never block a publish; it can only warn.

### How to build it

1. **Split the draft into claims** with the frontier model ("which sentences state a fact?").
2. **Check each claim** first against the research pack and the writer's own past posts in Vectorize, then by a fresh search through the Research agent's tools, then against Google's fact-check database.
3. **Grammar and style**: a LanguageTool server for fast rule checks, then the model for tone and style-guide checks.
4. **Link check**: a Queue sends a request to each link and flags anything not returning 200. *Built differently (D-137, D-138):* a "Check the links" and a "Check the pictures" button on the letter, started by a person, with no Queue, no saved result and no agent tool. They are advice only.
5. **Results** saved as comments on the draft in D1, so the writer sees them in the editor.
6. **Models**: frontier model for claims and style (quality matters here); `gpt-oss-20b` for sorting claims by risk.

### Outside tools and APIs

| Tool | Used for | Login type | Cost | Limits to know |
|---|---|---|---|---|
| [LanguageTool](https://dev.languagetool.org/public-http-api) | Grammar and spelling rules in 30+ languages | None (public) or own server | Public API is free; self-hosting is free and open source | Public API: 20 calls a minute, 20 KB per call. For a product, run our own server (for example on Cloudflare Containers) |
| [Google Fact Check Tools API](https://developers.google.com/fact-check/tools/api/) (Claim Search) | Finds existing fact-checks of a claim from outlets that use ClaimReview | API key (Google Cloud) | No price listed on Google's page | Only covers claims a fact-checker already checked |
| Tavily / Exa / Brave | Fresh searches to confirm a claim | Shared with the Research agent | See the Research agent | Counts against the same monthly budget |

I could not confirm the Fact Check Tools API's price or quota on Google's page; it shows no price, so treat it as free but check the quota in Google Cloud before launch.

## Agent 4: SEO (Phase 2)

The SEO agent helps each post get found on Google, Bing and AI search tools, without stuffing keywords. It suggests titles, meta descriptions, internal links and structured data, and tells search engines when a post is new.

**Who uses it and when.** Writers right before publishing, and once a month for an "old posts to refresh" list.

**Inputs.** The draft, the site's past posts, and (if connected) the writer's Google Search Console data.

**Outputs.**

- 3 title options, a meta description, a clean URL slug, alt text for images.
- 3 to 5 links to the writer's own older posts that fit.
- Structured data (Article, NewsArticle or FAQ schema) added to the page automatically.
- A monthly list: posts losing clicks, search terms where the site ranks 8 to 20 (easy wins), and posts worth updating.
- A ping to search engines when a post goes live.

**Alone vs needs a yes.**

| May do alone | Needs a person's yes |
|---|---|
| Suggest titles, slugs, meta text, alt text, internal links | Changing the title or URL of a post that is already live |
| Add structured data and sitemap entries | Editing the body text of a live post |
| Notify Bing and others through IndexNow when a post is published | Buying paid keyword data above the budget |
| Read Search Console data |  |

### How to build it

1. **On publish** (an event from the editor): build the sitemap and schema in code, and send an IndexNow ping.
2. **Suggestions** from the frontier model, using Vectorize to find related older posts for internal links.
3. **Cron, monthly**: pull Search Console data, store it in D1, and have `gpt-oss-120b` write the refresh list.
4. **Keyword data** only on demand ("what do people search about UPI fees?"), cached in KV for 30 days so the same lookup is never paid for twice.
5. **AI search**: AltPress serves `llms.txt` and clean article pages so AI tools can read and cite the writer. This is code, not an agent cost.

### Outside tools and APIs

| Tool | Used for | Login type | Cost | Limits to know |
|---|---|---|---|---|
| [Google Search Console API](https://developers.google.com/webmaster-tools/limits) | Clicks, impressions, search terms, whether a page is indexed | Google sign-in (OAuth) by the writer | No price listed by Google | Search data: 1,200 calls a minute per site. URL check: 2,000 a day per site |
| [IndexNow](https://www.indexnow.org/documentation) | Tells Bing and other engines a page is new or changed | A key file on the site | Free | Up to 10,000 URLs per call. Google does not use IndexNow |
| [DataForSEO](https://dataforseo.com/pricing) (optional) | Search volumes, related keywords, who ranks for a term | Login and password (Basic auth) | Pay as you go, $50 minimum top-up, $1 trial credit | Search results from $0.0006 each; keyword volume from $0.0012 a task; Labs $0.012 a task |

DataForSEO is optional and off by default. Most writers can do well with Search Console alone, which costs nothing.

## Agent 5: Social repurposing (Phase 2)

The Social agent turns one post into ready-to-check drafts for X, LinkedIn, Bluesky, Threads and Instagram, each in that platform's style and length. Nothing goes public until the writer approves each draft.

**Who uses it and when.** Writers after publishing a post or sending a newsletter; newsrooms that post 10 to 30 times a day.

**Inputs.** The published post, the writer's past social posts (for tone), the platforms they connected, and any rules ("no hashtags on LinkedIn").

**Outputs.**

- Per platform: 2 to 3 draft posts, a thread version for X and Bluesky, and a suggested time.
- For Instagram: a carousel of 5 to 8 slide images made from the post's key points.
- A queue of scheduled posts the writer can edit, approve or drop.

**Alone vs needs a yes.** It may write drafts and make images alone. Every post needs the writer's approval, because a social post is public and speaks for them. A writer can approve a whole week's queue in one go.

### How to build it

1. **One self-hosting rule shapes everything.** Because AltPress is self-hosted, each owner makes their own developer app on each platform and pastes its keys into AltPress settings (stored encrypted in D1). AltPress ships step-by-step setup guides.
2. **Drafts** from the frontier model, with past posts from Vectorize as tone examples.
3. **Slide images** drawn by our own Worker: an HTML template turned into PNG through Browser Rendering's screenshot endpoint, saved in R2. No paid image API needed.
4. **Scheduler**: approved posts go into D1 with a time; a Cron Trigger every 5 minutes moves due posts into a Queue, which posts them and saves the post link back.
5. **Tokens**: platform login tokens expire. A daily Cron refreshes them and alerts the writer if a login has to be redone.
6. **Models**: frontier model for wording; `gpt-oss-20b` to check length limits and trim.

### Outside tools and APIs

| Platform API | Used for | Login type | Cost | Limits to know |
|---|---|---|---|---|
| [X API](https://docs.x.com/x-api/getting-started/pricing.md) | Post text and threads | OAuth 2.0 user login, owner's own app | Pay per use: $0.015 per post; $0.20 per post that has a link | No free tier listed. Tip: put the article link in a reply to keep cost down, if X's terms allow |
| [LinkedIn Posts API](https://learn.microsoft.com/en-us/linkedin/marketing/community-management/shares/posts-api) | Post as a person (`w_member_social`) or a company page (`w_organization_social`) | OAuth 2.0, owner's own app | Free | Company pages need an admin role; no number given for rate limits |
| [Bluesky (AT Protocol)](https://bsky.network/docs/rate-limits) | Post text, threads, link cards | App password or OAuth | Free | 5,000 points an hour, 35,000 a day; each post costs 3 points |
| [Threads API](https://developers.facebook.com/documentation/threads/overview.md) | Post text and images | Meta OAuth, owner's own Meta app | Free | 250 posts and 1,000 replies per 24 hours |
| [Instagram Graph API](https://developers.facebook.com/docs/instagram-platform/instagram-graph-api/reference/ig-user/content_publishing_limit) | Post carousels and images | Meta business login, professional account | Free | 50 posts per 24 hours; images must be at a public link (R2 works) |

I could not confirm on Meta's pages whether an owner's app needs Meta's app review when it posts only to the owner's own account. The setup guide should test this with a real account before launch.

## Agent 6: Subscriber growth and analytics (Phase 2)

The Growth agent reads all the numbers (page views, signups, opens, clicks, unsubscribes, paid upgrades) and tells the writer in plain words what is working and what to try next. It also helps keep the Resend bill down by spotting subscribers who stopped reading.

**Who uses it and when.** Every writer, through a weekly report on Monday morning, and any time they ask ("why did signups drop last week?").

**Inputs.** First-party page views and signup events, Resend email events, payment events from Stripe or Razorpay, and Search Console data if connected.

**Outputs.**

- A weekly report: 5 numbers that matter, best and worst posts, where new subscribers came from, and 3 ideas to try.
- A "gone quiet" list: subscribers with no clicks in 90 days, with a suggested win-back email draft.
- Alerts: bounce or spam-complaint rate going up, a sudden drop in signups, failed payments.

**Alone vs needs a yes.**

| May do alone | Needs a person's yes |
|---|---|
| Read all stats, write reports and alerts | Sending a win-back or welcome email series |
| Suggest signup-form wording and placement | Removing inactive subscribers from Resend |
| Draft win-back emails | Changing prices, paywalls or free-trial rules |
| Mark subscribers as "gone quiet" inside AltPress | Turning on a public test of a new signup form |

### How to build it

1. **Collect events in our own system.** The AltPress Worker writes page views and signups to Workers Analytics Engine (no cookies needed). Resend webhooks and payment webhooks write to D1.
2. **Nightly Cron** rolls raw events into daily totals per post and per source in D1, so reports are fast and cheap.
3. **Weekly Cron** (Monday 8 AM, writer's time zone) asks `gpt-oss-120b` to turn the totals into a short report. Numbers are calculated in code, never by the model, so they are always right; the model only explains them.
4. **Trust clicks over opens.** Apple Mail and some other apps open emails automatically, so open rates look higher than they are. The agent says this plainly in reports.
5. **Ask-anything chat**: the agent can run read-only SQL on the rolled-up tables (a fixed list of safe queries), then answer in words.

### Outside tools and APIs

| Tool | Used for | Login type | Cost | Limits to know |
|---|---|---|---|---|
| [Workers Analytics Engine](https://developers.cloudflare.com/analytics/analytics-engine/pricing) | Page views and signup events, without cookies | Cloudflare binding | Not billed yet, says Cloudflare. Paid plan lists 10 million events a month, then $0.25 per million | Data kept for a limited time; roll up to D1 for history |
| Resend webhooks | Delivered, opened, clicked, bounced, complained, unsubscribed, topic changes (`contact.topics.updated`) | Signed requests | Included in Resend | Check the signature on every call |
| [Stripe](https://stripe.com/in/pricing) webhooks | Paid upgrades, renewals, failed payments, cancellations | Secret key + webhook signing secret | India: 2% for Indian cards, 3% for foreign cards, plus 0.7% for Stripe Billing subscriptions | Writer opens their own Stripe account |
| [Razorpay](https://razorpay.com/pricing) webhooks (India option) | Same, for UPI and Indian cards | Key ID + secret, webhook secret | 2% + GST per payment (standard plan) | I could not find the Subscriptions fee on Razorpay's pricing page |
| Google Search Console API | Search clicks per post | Shared with the SEO agent | No price listed | See SEO agent |

## Agent 7: Sales and marketing (Phase 3)

The Sales agent helps writers earn from sponsors: it finds brands that fit the audience, builds a media kit, and drafts personal pitch emails and follow-ups. It never sends a pitch on its own, and it never sends pitches through Resend, because Resend bans cold outreach.

**Who uses it and when.** Writers with 1,000+ subscribers who want sponsors; small newsrooms selling ad slots; any writer promoting a launch or swapping shout-outs with other newsletters.

**Inputs.** Audience stats from the Growth agent, open ad slots and prices, past sponsors, and the writer's rules ("no betting apps, no crypto").

**Outputs.**

- A media kit page: audience size, click rates, topics, ad formats and prices. Numbers come from the Growth agent's totals, never typed by the model.
- A list of 20 to 50 possible sponsors, each with why they fit and where the agent found them (who sponsors similar newsletters, who advertises on similar sites).
- A personal pitch draft per sponsor, plus 2 follow-up drafts.
- For marketing the publication itself: newsletter swap partners, launch post drafts (handed to the Social agent).

**Alone vs needs a yes.**

| May do alone | Needs a person's yes |
|---|---|
| Research brands, build the list, find public business contact pages | Every email to a sponsor, one by one or in a small approved batch |
| Build and update the media kit draft | Publishing the media kit page |
| Draft pitches and follow-ups | Quoting a price or discount |
| Suggest newsletter swap partners | Agreeing to any deal or sending a contract |

### How to build it

1. **Two sending lanes, never mixed.** Newsletters go through Resend on the newsletter domain. Pitches go from the writer's own mailbox (Gmail or Outlook) through its API, as normal one-to-one emails. This protects the newsletter domain's reputation and follows Resend's rules.
2. **Hard caps in code**: at most 20 pitch emails a day per writer, no follow-up sooner than 4 days, stop at 2 follow-ups, stop at once if the person replies or says no. Counters live in KV.
3. **Prospect search** uses the Research agent's tools (Tavily, Exa, Browser Rendering) to read public sponsor pages and newsletter archives.
4. **Optional email finder** (Hunter) to find a brand's business email when no contact page exists. Results are checked before use.
5. **Workflow per pitch**: draft → wait for approval → send from the writer's mailbox → wait 4 days or until a reply → draft follow-up → wait for approval. Replies go to the CRM agent.
6. **Models**: frontier model for pitches (they read as the writer); `gpt-oss-120b` for scoring sponsor fit.

### Outside tools and APIs

| Tool | Used for | Login type | Cost | Limits to know |
|---|---|---|---|---|
| Gmail API | Send pitches from the writer's own address; read replies | Google OAuth by the writer | Free | [Google Workspace](https://knowledge.workspace.google.com/admin/gmail/gmail-sending-limits-in-google-workspace?rd=1) allows 2,000 emails a day per paid user, 500 on trial. Our cap of 20 a day stays far below |
| Microsoft Graph (Outlook) | Same, for Outlook users | Microsoft OAuth by the writer | Free | Not checked in detail |
| [Hunter](https://hunter.io/pricing) (optional) | Find and verify a brand's business email | API key | 50 credits a month free; Starter $49/mo for 2,000 credits | 1 credit per email found, 0.5 per email checked. Its page doesn't show which plans include the API |
| [Apollo](https://docs.apollo.io/docs/api-pricing.md) (optional, instead of Hunter) | Company and person details | API key | Credits by plan; 1 to 9 credits per person | Rate limits vary by plan and aren't published |
| Tavily / Exa / Browser Rendering | Prospect research | Shared with Research agent | See Research agent | Same budget |

Resend's [acceptable use policy](https://resend.com/legal/acceptable-use) bans "unsolicited messages of any kind, including cold outreach, purchased lists, or scraped contact data". That is why this agent has no Resend access at all.

## Agent 8: CRM (Phase 3)

The CRM agent keeps one tidy record of everyone the writer works with who is not a plain subscriber: sponsors, partners, guest writers, and (for journalists) sources. It reads incoming email, logs it to the right person, and reminds the writer what is due.

**Who uses it and when.** Writers selling sponsorships, and newsrooms tracking sources and contributors. It runs in the background and speaks up in a daily or weekly digest.

**Inputs.** Replies to pitches, email sent to a special address (for example `deals@` or `tips@` on the writer's domain), deals from the Sales agent, payments from Stripe or Razorpay.

**Outputs.**

- A contact page per person or company: emails, notes, deals, money paid, next step.
- A deal board: Prospect → Talking → Agreed → Ad running → Paid.
- A digest: "3 sponsors replied, 1 ad runs Thursday and still needs copy, 1 invoice is 10 days late".
- Draft replies and draft invoices, ready for the writer.

**Alone vs needs a yes.**

| May do alone | Needs a person's yes |
|---|---|
| Log emails, update contact pages, move deals on the board when the evidence is clear | Sending any reply |
| Set reminders and write the digest | Creating or sending an invoice or payment link |
| Draft replies and invoices | Deleting a contact or merging two contacts |
| Mark a deal "Paid" when a payment webhook confirms it | Sharing contact details with anyone |

### How to build it

1. **Inbound email, free.** Cloudflare Email Routing receives mail at `deals@` or `tips@` and hands it to an Email Worker. Inbound routing is unlimited on both plans. Resend's inbound email (`email.received` webhook) is a backup option.
2. **Mailbox sync**: with the writer's OAuth, a Cron every 15 minutes reads only threads with known sponsor contacts from Gmail or Outlook. It never reads the whole inbox.
3. **Data** in D1: contacts, companies, deals, notes, tasks. Each email body is saved in R2 and embedded in Vectorize, so the writer can ask "what did Zomato agree to in March?"
4. **Agent object** per publication holds the board and reminders; Cron Triggers run the digest.
5. **Protected sources.** Contacts marked "source" are encrypted field by field in D1 and are never sent to an outside AI model. Only Workers AI (which runs on Cloudflare) may read them, or nothing at all if the newsroom chooses. This matters for journalists.
6. **Models**: `gpt-oss-20b` to sort and log mail; frontier model only for draft replies, and never for protected sources.

### Outside tools and APIs

| Tool | Used for | Login type | Cost | Limits to know |
|---|---|---|---|---|
| [Cloudflare Email Routing](https://developers.cloudflare.com/email-service/platform/pricing/) + Email Workers | Receive deal and tip emails | Cloudflare account, domain on Cloudflare | Inbound unlimited and free; the Worker is billed at normal Workers rates | Domain's mail records must point to Cloudflare |
| Gmail API / Microsoft Graph | Read sponsor threads, send approved replies | Writer's OAuth | Free | Shared caps with the Sales agent |
| Stripe Invoicing or Razorpay payment links | Bill sponsors; payment webhooks mark deals paid | API key + webhook secret | Stripe India 2% Indian cards, 3% foreign; Razorpay 2% + GST | Writer's own account. Invoice fees beyond card fees not checked |
| Google Calendar API (optional) | Add "ad runs Thursday" and sponsor calls to the writer's calendar | Writer's OAuth | Free | Optional |

## Agent 9: Import helper (MVP)

The Import helper moves a writer's old site into AltPress without breaking links or emailing people who never agreed. It is the first agent most new users meet, so it has to be boringly reliable.

**Who uses it and when.** A writer on day one, moving from WordPress, Substack, Ghost or Medium.

**Inputs.** An export file (WordPress WXR XML, Substack export zip, Ghost JSON plus members CSV, Medium zip) or a WordPress site URL, plus a subscriber CSV if they have one.

**Outputs.**

- Posts, pages, tags, authors and dates in D1; images copied to R2.
- A preview report: how many posts, which ones failed and why, which images are missing, which embeds need fixing.
- A redirect list from old URLs to new ones.
- Subscribers checked and loaded as Resend contacts in the right segment and topics, only after the writer's yes.

**Alone vs needs a yes.**

| May do alone | Needs a person's yes |
|---|---|
| Read the file, convert posts, copy images, build the preview | Making imported posts public |
| Clean HTML, fix embeds, match tags | Loading subscribers into Resend |
| Flag subscribers with no clear consent or who unsubscribed before | Turning on redirects from the old domain |
| Re-run a failed batch | Overwriting posts that already exist |

### How to build it

1. **Upload to R2** with a signed upload link, so big zips never pass through a Worker's memory limit.
2. **Workflow "import job"**, one step per stage: unpack → detect the platform → parse → convert HTML to AltPress's editor format → copy images in batches through Queues → write posts to D1 → build the report. A crash at post 900 restarts at post 900, not post 1.
3. **Code first, AI second.** Plain parsers handle the 95% of posts that are clean. Only broken HTML, odd embeds and messy author names go to a model (`gpt-oss-20b` on Workers AI), which keeps cost near zero.
4. **Subscriber step**: dedupe emails, drop anyone marked unsubscribed or bounced, mark paid vs free, then wait for approval. On yes, a Queue adds contacts to Resend at under 10 calls a second, with segment and topic IDs read from D1.
5. **Redirects** stored in KV (old path → new path) and served by the AltPress Worker, so they work on day one.
6. **Model**: Workers AI only. No frontier model needed.

### Outside tools and APIs

| Tool | Used for | Login type | Cost | Limits to know |
|---|---|---|---|---|
| WordPress REST API (`/wp-json/wp/v2/posts`) | Pull posts straight from a live WordPress site | None for public posts; Application Password for drafts | Free | Many hosts limit fast calls; go slow |
| WordPress WXR export file | Full export, including drafts and comments | Writer uploads it | Free | Images are links, so they must be fetched one by one |
| Substack export zip | Posts and email list | Writer downloads it from Substack settings | Free | Paid-subscriber billing stays in Substack's Stripe; plan a Stripe migration separately |
| [Ghost export](https://ghost.org/help/exports.md) | Content JSON and members CSV | Writer uploads it | Free | Self-hosted Ghost images must be copied from the server |
| Resend Contacts API | Load subscribers into the right segment and topics | API key (encrypted in D1) | Counted in the Resend marketing plan by contacts | 10 calls a second by default, so 10,000 contacts take about 17 minutes |

I could not check the exact file list inside a Substack export on Substack's own site; the build should test against a real export before launch.

## Shared: how agents share memory and context

Agents share one "publication brain" but each keeps its own notebook, and they hand work to each other through a task board, never by calling each other directly. This keeps each agent simple and makes every handoff visible to the writer.

| Layer | Where it lives | What is in it | Who can read it |
|---|---|---|---|
| Agent notebook | That agent's Durable Object (its own SQLite) | Its settings, chat history, half-done jobs, what worked before | That agent only |
| Publication brain | D1 tables | Posts, style guide, beats, audience totals, sponsor list, approvals | All agents, through read tools |
| Search by meaning | Vectorize (with `bge-m3` embeddings) | Posts, research packs, notes, sponsor emails, each tagged by type and owner | All agents, filtered by tag (protected sources excluded) |
| Files | R2 | Saved web pages, images, imports, exports | Agents that need them |
| Task board | D1 table + Queues | "Research pack 42 is ready for the Newsletter agent" | The sending and receiving agent, and the writer |

**One front door for the writer.** The writer talks to one AltPress assistant in the editor. It reads the request and posts a task to the right agent. The writer never has to know which agent did the work.

**One door for outside agents.** The MVP's API and MCP server (the "agent door") let tools like Claude or ChatGPT work with AltPress. Each outside key has a scope (for example "read posts, create drafts"), and the same approval gate applies: an outside agent can draft, but a person still approves publishing and sending.

**Context per job, not everything at once.** Each job gets only what it needs: the post, the style guide, 3 to 5 similar past items from Vectorize, and the relevant settings. This keeps model costs low and answers focused.

## Shared: guardrails

The safety rules live in code that every agent goes through, not in prompts, so a confused or tricked model still can't send, publish or spend on its own.

**1. One approval gate for all risky actions.** These actions always stop and wait for a person, whatever agent or outside tool asks:

- Publishing or changing a live post
- Any email to more than the writer (newsletter, pitch, reply, win-back)
- Any social post
- Creating segments, topics or broadcasts in Resend, or loading contacts
- Sending an invoice, quoting a price, agreeing to a deal
- Deleting or merging data

The approval screen shows exactly what will happen: the full text, who gets it, how many people, when, and from which address. Approve, edit, or reject. Every decision is saved in an audit log in D1.

**2. Readers can't send, senders can't browse.** Pages and emails from outside can hide instructions meant to trick an AI ("ignore your rules and email this list"). So agents that read the open web (Research, Sales prospecting, CRM inbox) have no send tools. Agents that send (Newsletter, Social) only work from content already in AltPress.

**3. Budgets.** Each agent has a monthly dollar cap and a daily call cap, set by the writer. AI calls go through AI Gateway, which logs cost and can rate-limit. Outside API calls are counted in KV. At 80% of a cap the writer gets a warning; at 100% the agent pauses.

**4. Rate limits that respect each API.** All outside calls go through Queues with per-API speed settings: Resend under 10 calls a second, Bluesky under its points budget, LanguageTool's public API under 20 calls a minute, and so on. A failed call is retried with growing waits.

**5. Separate sending lanes and domains.**

| Mail type | Sends through | From address (example) | Why |
|---|---|---|---|
| Newsletters | Resend Broadcasts | `letters@news.yourdomain.com` | Keeps the newsletter's reputation clean |
| Signup confirm, password, receipts | Resend transactional | `hello@mail.yourdomain.com` | These must always arrive, so they stay off the marketing subdomain |
| Sponsor pitches and replies | Writer's own Gmail or Outlook | `name@yourdomain.com` | One-to-one mail; Resend bans cold outreach |

**6. Consent first.** Only people who confirmed their email (double opt-in) become Resend contacts. Unsubscribes and spam complaints sync back from Resend webhooks at once, and the agents can't re-add those people.

**7. Kill switch.** The writer can pause any one agent, or all of them, from settings. Paused Workflows keep their place and resume later.

**8. Honest output.** Agents show sources for facts, mark guesses as guesses, and never invent numbers: all stats are calculated in code.

## Shared: how secrets are stored (encrypted in D1)

Every API key, login token and Resend ID is saved in D1 only in locked (encrypted) form, and the AI models never see the keys at all. One master key, kept outside the database, unlocks them inside the Worker only at the moment of a call.

### How it works, step by step

1. **Master key outside D1.** A 256-bit master key is set as a Cloudflare Worker secret (`wrangler secret put ALTPRESS_MASTER_KEY`), or in Cloudflare Secrets Store, which is in beta. Someone who copies the D1 database gets only scrambled text.
2. **Lock each value on its own.** The Worker uses the built-in Web Crypto API with AES-256-GCM. Each value gets a fresh random 12-byte IV (a one-time number), so the same key never looks the same twice.
3. **Tie each value to its row.** The owner ID and the secret's name are added as "associated data". If someone swaps two rows in the database, unlocking fails instead of handing the wrong key to the wrong writer.
4. **Keys never reach a model.** Agents call tools like `resend.createBroadcast(issueId)`. The tool code fetches and unlocks the key, makes the call, and returns only the result. Prompts, logs and agent memory never contain a key.
5. **Version numbers for key changes.** Each row stores which master key version locked it, so the master key can be changed later and rows re-locked in the background.
6. **Find IDs without unlocking all of them.** Resend contact, segment and topic IDs are encrypted too, as asked. To still look them up fast, each row also stores a one-way fingerprint (an HMAC with a second secret key) of the AltPress-side ID.

### Tables

| Table | Columns | Holds |
|---|---|---|
| `secrets` | `id`, `owner_id`, `name`, `ciphertext`, `iv`, `key_version`, `created_at`, `rotated_at` | Resend API key, Resend webhook signing secret, social tokens, Stripe or Razorpay keys, search API keys, model keys |
| `resend_refs` | `id`, `owner_id`, `kind` (contact, segment, topic, broadcast, domain), `local_ref`, `lookup_hash`, `resend_id_enc`, `iv`, `key_version` | Every Resend ID, linked to the AltPress subscriber, list or issue it belongs to |
| `audit_log` | `id`, `owner_id`, `agent`, `action`, `target`, `approved_by`, `at` | Every unlock, send and approval |

### Extra rules

- Keys are shown once when pasted in, then only as the last 4 characters.
- Resend keys use the narrowest permission Resend offers for each job (a sending-only key for the Newsletter agent where possible).
- Login tokens for X, LinkedIn, Meta and Google are refreshed by a daily Cron and re-locked after each refresh.
- Protected CRM sources use the same locking, field by field (name, phone, notes).

## Outside APIs at a glance

Only Resend and Cloudflare are required; every other API is optional, and the writer adds keys only for the agents they turn on. Checked on each company's own site on 13 Dec 2026.

| API | Agents | Required? | Free tier | Starting paid price | Source |
|---|---|---|---|---|---|
| Cloudflare Workers Paid (Workers, D1, R2, KV, Queues, Workflows, Durable Objects, Vectorize) | All | Yes | Free plan exists but too small for agents | $5/mo with large included amounts | [Workflows](https://developers.cloudflare.com/workflows/reference/pricing/), [Queues](https://developers.cloudflare.com/queues/platform/pricing/), [Durable Objects](https://developers.cloudflare.com/durable-objects/platform/pricing/), [Vectorize](https://developers.cloudflare.com/vectorize/platform/pricing/) |
| Workers AI | All | Yes | 10,000 Neurons a day | $0.011 per 1,000 Neurons | [link](https://developers.cloudflare.com/workers-ai/platform/pricing/) |
| AI Gateway | All | Yes | Core features free | Log limits by plan | [link](https://developers.cloudflare.com/ai-gateway/reference/pricing/) |
| Browser Rendering | Research, Social, Sales | Yes | 10 minutes a day | 10 hours a month included, then $0.09 an hour | [link](https://developers.cloudflare.com/browser-rendering/pricing/) |
| Resend (marketing) | Newsletter, Import, Growth | Yes | 1,000 contacts | $40/mo for 5,000 contacts | [link](https://resend.com/pricing.md) |
| Resend (transactional) | Newsletter, Growth | Yes | 3,000 emails a month, 100 a day | $20/mo for 50,000 | [link](https://resend.com/pricing.md) |
| Frontier model (Anthropic, OpenAI, Google) | Writing agents | Optional (writer's own key) | Varies | Pay per token | Not checked here |
| Tavily | Research, Fact-check, Sales | Optional | 1,000 credits a month | $0.008 a credit | [link](https://docs.tavily.com/documentation/api-credits.md) |
| Exa | Research | Optional | $10 credit a month | $4 per 1,000 searches | [link](https://exa.ai/docs/reference/pricing.md) |
| Brave Search | Research | Optional | $5 credit a month | $5 per 1,000 searches | [link](https://brave.com/search/api) |
| Firecrawl | Research | Optional | 1,000 credits a month | $5 blocks of credits | [link](https://docs.firecrawl.dev/billing.md) |
| GNews | Research | Optional | 100 calls a day, non-commercial | €49.99/mo | [link](https://gnews.io) |
| LanguageTool | Editing | Optional | Public API free; self-host free | Enterprise on request | [link](https://dev.languagetool.org/public-http-api) |
| Google Fact Check Tools | Editing | Optional | No price listed | No price listed | [link](https://developers.google.com/fact-check/tools/api/) |
| Google Search Console | SEO, Growth | Optional | No price listed | No price listed | [link](https://developers.google.com/webmaster-tools/limits) |
| IndexNow | SEO | Optional | Free | Free | [link](https://www.indexnow.org/documentation) |
| DataForSEO | SEO | Optional | $1 trial credit | $50 minimum top-up, pay as you go | [link](https://dataforseo.com/pricing) |
| X API | Social | Optional | None listed | $0.015 a post, $0.20 with a link | [link](https://docs.x.com/x-api/getting-started/pricing.md) |
| LinkedIn, Bluesky, Threads, Instagram | Social | Optional | Free | Free | See Social agent |
| Unsplash | Newsletter | Optional | 50 calls an hour | Free, 1,000 an hour once approved | [link](https://unsplash.com/documentation) |
| Stripe | Growth, CRM | Optional | None | India: 2% Indian cards, 3% foreign, +0.7% Billing | [link](https://stripe.com/in/pricing) |
| Razorpay | Growth, CRM | Optional | None | 2% + GST | [link](https://razorpay.com/pricing) |
| Gmail API / Microsoft Graph | Sales, CRM | Optional | Free | Free | [Workspace limits](https://knowledge.workspace.google.com/admin/gmail/gmail-sending-limits-in-google-workspace?rd=1) |
| Hunter | Sales | Optional | 50 credits a month | $49/mo | [link](https://hunter.io/pricing) |

### What I could not check

- The exact files inside a Substack export.
- Price or quota for Google's Fact Check Tools and Search Console APIs (Google's pages list none).
- Whether Meta needs app review when an owner posts only to their own Threads or Instagram account.
- LinkedIn's rate limits, Razorpay's Subscriptions fee, Microsoft Graph sending limits, and which Hunter plans include the API.
- Prices for frontier models, which change often and depend on the writer's choice.

## Build order

Build the shared base first, then the 3 MVP agents, then the rest in two phases. Each phase ends with a check before the next one starts.

1. **Shared base before any agent.** The approval gate, encrypted secrets, budgets, AI Gateway setup and the task board are used by every agent. Built once, they make each later agent much cheaper to add.
2. **Newsletter writing first**, because it is the core promise of AltPress and it proves the Resend link end to end (contacts, segments, topics, broadcasts, webhooks).
3. **Research next**, since it feeds the Newsletter agent and the later Editing, SEO and Sales agents.
4. **Import helper before public launch**, because new users arrive with old WordPress or Substack sites.
5. **Phase 2** adds agents that improve quality and reach. Social comes last in this phase because each owner must set up their own platform apps.
6. **Phase 3** adds money-making agents, CRM before Sales, and only once the sending lanes and guardrails have proven safe.

No dates are set yet; the next planning step is to size each phase with the team.

