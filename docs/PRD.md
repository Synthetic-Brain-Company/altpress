# AltPress MVP plan

Repo copy of the Claude Doc "AltPress MVP plan" (revision 19), copied on 15 Dec 2026. The pictures stay in the Claude Doc and are named below in italics where they sit. **(proposed)** From now on this file is the master: change it here, in the same PR as the code, and keep the Claude Doc only as history.

This file says what the first version (MVP) does and does not do. If a feature is not here, it is not in the MVP: ask before building it.

Lines written as "you" or "I suggest" are notes from the planning stage to Mridu. A choice is settled only when it says Mridu confirmed it, or when it is marked confirmed in `docs/DECISIONS.md`.

---

## The idea

**AltPress is one open-source app that gives a writer a blog and a newsletter on their own Cloudflare account, for a few dollars a month, with AI helpers built in.** Think WordPress plus Substack, but you own the data and the bill stays tiny.

**Who it is for:** independent writers, bloggers, creators, small news sites and journalists who want their own site and email list without paying a platform a cut of their income.

**What makes it different:**

- **You own everything.** Posts, images and your subscriber list live in your own Cloudflare account. You can export all of it in one click.
- **Very cheap to run.** It runs on Cloudflare's "serverless" products, which means you pay only when someone actually uses the site, not for a server that sits idle all day. A small blog should cost close to nothing.
- **Built for AI agents.** Every action a writer can do in the dashboard (write a draft, schedule a post, find subscribers) can also be done by an AI agent through a safe, permission-based door. AltPress ships with its own helper agents too.

## MVP features

**The first version does five jobs well: write, publish, email, grow a list, and leave with your data. Everything else waits.** "Must" means it ships in the first version. "Later" means it waits until people are using the product.

### 1. Writing and publishing

| Feature | What it means | When |
|---|---|---|
| Block editor | A clean writing screen with headings, images, quotes, embeds (YouTube, X) and code. Saves as you type. | Must |
| Drafts, schedule, publish | Save a draft, pick a date and time, or publish now. | Must |
| Images | Drag in an image; it is stored and resized for fast loading. | Must |
| Tags and categories | Group posts so readers can browse by topic. | Must |
| Post SEO fields | Custom title, description, link (slug) and share image for each post. | Must |
| Staff roles | Owner, Editor (can publish anyone's post), Author (writes own posts). | Must |
| Version history | See and restore older versions of a post. | Later |
| Comments | Reader comments under posts. | Later |
| Multiple authors' pages, series, podcasts | Bigger publishing features. | Later |

### 2. Newsletter and subscribers

| Feature | What it means | When |
|---|---|---|
| Connect Resend | Owner pastes a Resend API key in the setup wizard. AltPress adds the sending domain, topics and webhook in Resend for them. | Must |
| Subscribe form | A sign-up box on the site and a simple sign-up page. | Must |
| Double opt-in | New subscribers click a link in their email to confirm. AltPress does this itself; the person becomes a Resend contact only after they confirm. | Must |
| Topics readers can pick | Readers choose what they get, for example "Weekly newsletter" or "Breaking news". These are Resend topics. | Must |
| Send a post as an email | One button: publish on the site and send it as a Resend broadcast, now or at a set time. | Must |
| One-click unsubscribe | Resend's own preference page lets readers leave one topic or everything. AltPress copies the change back into D1. | Must |
| Subscriber list | Search, add, remove, tag, and import or export as a CSV file. D1 is the master copy; Resend holds a mirror for sending. | Must |
| Bounce and spam handling | Resend tells AltPress (by webhook) when an email bounces or someone marks it as spam; AltPress stops sending to them. | Must |
| Reader login by magic link | Readers sign in with a link sent to their email, no password. Sent through Resend's transactional email. | Must |
| Paid subscriptions | Readers pay monthly or yearly to read some posts. Needs Stripe. | Later (first thing after MVP) |
| Welcome emails and simple automations | An email that goes out when someone joins. Resend has its own automations for this. | Later |
| Segments for targeted sends | Send to only some subscribers, for example paid readers or one city. These are Resend segments. | Later (MVP uses one "All subscribers" segment) |

### 3. Reader site and SEO

| Feature | What it means | When |
|---|---|---|
| One good default theme | Fast, clean, works on phones, light and dark. | Must |
| Custom domain | Use your own web address. | Must |
| Pages | About, Contact and similar pages that are not posts. | Must |
| SEO basics | Sitemap, RSS feed, structured data for Google, share previews for social apps. | Must |
| Fast by default | Pages are saved at Cloudflare's edge so they load fast everywhere. | Must |
| Search on the site | Readers search your posts. | Later |
| Theme marketplace and full theme editor | Many themes and deep design control. | Later (MVP gives logo, colours, fonts) |

### 4. Owner admin and analytics

| Feature | What it means | When |
|---|---|---|
| Dashboard | Your posts, drafts, subscriber count and recent activity in one place. | Must |
| Site settings and branding | Site name, logo, colours, fonts, social links. | Must |
| First-party analytics | Page views, top posts and where readers come from, counted by AltPress itself with no cookies and no Google. | Later (Mridu moved it after the MVP, D-141) |
| Email stats | Sent, delivered, bounced and clicks for each newsletter. | Must (opens: Later) |
| Google Analytics, Tag Manager and code snippets | Paste a Google Analytics or Tag Manager ID, or code for the header or body of the reader site. Owner only. Added by Mridu on 31 Dec 2026 (D-142). | Must |
| Revenue and growth reports | Paid-subscriber money, churn, growth charts. | Later |

### 5. Self-hosting and setup

| Feature | What it means | When |
|---|---|---|
| One-command setup | Run one command; it creates everything in your Cloudflare account and gives you a link. | Must |
| Setup wizard | First screen asks for site name, your email and your domain. | Must |
| Easy updates | One command (or one button) to get the newest version without losing data. | Must |
| Automatic backups | Daily copy of the database to your own storage. | Must |
| "Deploy to Cloudflare" button | Set up from a web page, no terminal. | Later |
| Hosted version run by you | A paid managed plan for people who do not want to self-host. | Later (business decision) |

### 6. Data ownership, import and export

| Feature | What it means | When |
|---|---|---|
| Full export | One zip with every post (as Markdown and JSON), every image and the subscriber list. | Must |
| Import from Substack | Upload Substack's export zip; posts and free subscribers come in. | Must |
| Import from WordPress | Upload WordPress's export file (WXR); posts, pages, tags and images come in. | Must |
| Old links keep working | Redirects from old post addresses so Google traffic is not lost. | Must |
| Import from Ghost, Beehiiv, Medium | More importers. | Later |
| Move paid subscribers from Substack | Needs Stripe connection. | Later |

### 7. Ready for AI agents

| Feature | What it means | When |
|---|---|---|
| Public API | Every dashboard action can also be done by a program. | Must |
| MCP server | MCP is a standard way for AI tools such as Claude to plug into apps. With it, any AI assistant can draft, edit or schedule posts in AltPress. | Must |
| Agent keys with limits | Each agent gets its own key with set powers, for example "can write drafts, cannot publish or email". | Must |
| Human approval step | Anything an agent wants to publish or email waits for a person to click Approve. | Must |
| Activity log | A record of what each person and agent did. | Must |
| Machine-readable site | An llms.txt file and clean Markdown copies of posts so AI search tools read and cite you correctly. | Must |
| Webhooks | AltPress tells other apps when something happens, for example "new subscriber". | Later |
| Agents from other people (plugin store) | Third parties ship agents for AltPress. | Later |

### 8. Built-in AI helper agents

| Agent | What it does | When |
|---|---|---|
| Newsletter writing agent | Turns your post into a newsletter version, writes subject lines, a short preview and social posts. | Must |
| Research agent | Takes a topic, searches the web, and gives a sourced brief and outline inside the editor. | Must |
| SEO helper | Suggests titles, descriptions and tags. Small enough to fold into the writing agent. | Must (inside the writing agent) |
| CRM agent | Tracks sponsors, brand deals and contacts, drafts follow-up emails. | Later |
| Sales and marketing agent | Finds sponsors and growth ideas, drafts outreach. | Later |

## Email with Resend

**All AltPress email, both newsletters and login links, goes through Resend. Each owner connects their own Resend account, and AltPress keeps the master copy of every subscriber in D1.**

### Is newsletter sending really unlimited?

Mostly yes. Resend's pricing page says marketing plans "are not limited by the number of emails sent — only by the number of contacts." There are five catches:

- **It only covers broadcasts.** A broadcast is Resend's newsletter feature. A newsletter sent through the normal email API counts every reader against the transactional limit instead. So AltPress must send newsletters as broadcasts.
- **Login and confirm emails are billed separately.** Magic links, confirm-your-email and welcome emails are "transactional" mail, priced by the number of emails: Free gives 3,000 a month and 100 a day; Pro is $20 for 50,000 a month.
- **Broadcasts only reach saved contacts.** Every reader must be a contact in Resend first.
- **The free marketing plan is small:** 1,000 contacts, 3 segments, and a "Powered by Resend" line on the unsubscribe page (removing it needs Pro).
- **Paying per contact costs more than paying per email once a list grows.** See the cost section.

| Contacts | Resend marketing price per month |
|---|---|
| 1,000 | Free |
| 5,000 | $40 |
| 10,000 | $80 |
| 15,000 | $120 |
| 25,000 | $180 |
| 50,000 | $250 |
| 100,000 | $450 |
| 150,000 | $650 |

### How AltPress fits onto Resend

| In AltPress | In Resend | How it works |
|---|---|---|
| A subscriber | Contact | One contact per email address across the whole Resend account (Resend's rule since November 2025). AltPress creates it only after double opt-in, so unconfirmed sign-ups don't use up the contact limit. |
| The publication's list | One segment, "All subscribers" | Resend renamed "Audiences" to "Segments" and the Audiences API is being retired, so AltPress uses segments only. |
| What readers choose to get (Weekly newsletter, Breaking news, Tech) | Topics | Each topic's default is set once and can't change: the main newsletter is "opt-in" (everyone gets it), extras are "opt-out" (only those who ask). Readers change these on Resend's preference page. |
| Internal groups (imported from Substack, paid readers, VIPs) | Segments | Segments are hand-made lists, not rules. AltPress adds and removes people itself. |
| Extra details (first name, sign-up source, plan) | Contact properties | Text or number fields, used for "Hi {first name}" in emails. |
| A post sent as a newsletter | Broadcast | Sent to the segment plus one topic, now or at a set time. Without a topic, Resend ignores readers' topic choices, so AltPress always sets one. |
| Login links, confirm emails | Transactional emails | Sent with an idempotency key, a tag that stops Resend sending the same email twice if AltPress retries within 24 hours. |
| The sending address | Domain | A subdomain such as news.yoursite.com keeps newsletter reputation apart from the main site. Open and click tracking on for newsletters, off for login emails. |
| Delivery news | Webhook | Resend calls AltPress when something happens. Each call is signed; AltPress checks the signature before trusting it. Events used: email delivered, bounced, complained, opened, clicked, suppressed; contact updated; contact topics updated; suppression added. |
| Access | API keys | Two keys: a full-access key to manage contacts, topics and broadcasts, and a sending-only key locked to the domain for login emails. Resend never shows a key again after it is made, so AltPress is where it lives. |

### How a newsletter goes out

1. A reader signs up. D1 saves them as "pending" and Resend sends the confirm email.
2. The reader clicks the link. AltPress creates the Resend contact, adds it to the segment and the main topic, and saves the returned IDs, encrypted, in D1.
3. The writer clicks "Publish and email". AltPress creates a broadcast with the post, the segment, the topic and Resend's unsubscribe link, then sends or schedules it.
4. Resend reports deliveries, bounces, spam complaints, opens, clicks and unsubscribes by webhook. AltPress updates D1.
5. Each night a timed job checks that D1 and Resend still agree.

**Two limits to design around:** Resend's API takes 10 requests a second per account, shared by all keys, so contact changes go through a Queue that sends a few per second, and big imports use Resend's bulk import API. Resend may pause sending if bounces pass 4% or spam complaints pass 0.08%, which is another reason for double opt-in.

### Keeping Resend keys and IDs safe in D1

**Everything from Resend is stored encrypted: both API keys, the webhook signing secret, and every ID (contact, segment, topic, broadcast, domain, webhook and API key IDs).**

1. **One master key, kept outside the database.** The setup command makes a random 256-bit key and saves it as a Cloudflare Worker secret. Cloudflare keeps secrets encrypted; they are never written to D1, the code or backups.
2. **AES-256-GCM, built into Workers.** Each value is encrypted with the Web Crypto API that Workers already include, using a fresh random 12-byte starting number (IV) each time. GCM also notices if anyone changes the stored value.
3. **Each value is tied to its place.** The table, column and row ID are mixed in as extra checked data, so an encrypted value copied into another row will not decrypt.
4. **Stored as three parts:** the encrypted value, its IV, and the master key's version number.
5. **Lookups use a fingerprint.** Encrypted values can't be searched in SQL, but a webhook arrives with a contact ID and AltPress must find the subscriber. So AltPress also stores an HMAC fingerprint of each ID, made with a second secret key. The same ID always gives the same fingerprint, and the fingerprint can't be turned back into the ID.
6. **Decrypted only at the moment of use,** inside the Worker, just before calling Resend. The admin screen shows only the last 4 characters of a key.
7. **Key changes:** a new master key gets a new version number, and a background job re-encrypts old values.
8. **If the master key is lost,** the owner pastes their Resend API key again and AltPress re-reads the IDs from Resend's list APIs. Nothing is lost for good.

One honest note: a Resend ID can't do anything without the API key, so encrypting the IDs adds little real protection; the API key and webhook secret are what matter. Encrypting IDs mainly hides which Resend account a leaked database belongs to, and it costs the extra fingerprint step above.

Sources, read on Resend's own pages: [pricing](https://resend.com/pricing.md), [quotas and limits](https://resend.com/docs/knowledge-base/account-quotas-and-limits.md), [rate limit](https://resend.com/docs/api-reference/rate-limit.md), [audiences to segments](https://resend.com/docs/dashboard/contacts/migrating-from-audiences-to-segments.md), [topics](https://resend.com/docs/dashboard/contacts/manage-topics.md), [segments](https://resend.com/docs/dashboard/contacts/manage-segments.md), [contact properties](https://resend.com/docs/dashboard/contacts/properties.md), [create broadcast](https://resend.com/docs/api-reference/broadcasts/create-broadcast.md), [webhook events](https://resend.com/docs/webhooks/event-types.md), [verify webhooks](https://resend.com/docs/webhooks/verify-webhooks-requests.md), [API key permissions](https://resend.com/docs/api-reference/api-keys/create-api-key.md), [idempotency keys](https://resend.com/docs/dashboard/emails/idempotency-keys.md), [unsubscribe page](https://resend.com/docs/dashboard/settings/unsubscribe-page.md), [domains](https://resend.com/docs/dashboard/domains/introduction.md).

## Which Cloudflare product does what

**Almost the whole MVP fits inside Cloudflare. The ****two outside pieces are Resend for all email and Stripe for payments (later)****.**

| Cloudflare product | In plain words | What AltPress uses it for |
|---|---|---|
| Workers | Small programs that run on Cloudflare's servers worldwide, only when someone visits. | The whole app: reader site, admin dashboard, API, MCP server, login. |
| Workers static assets | Files Cloudflare serves as they are. | The dashboard's screens, theme files, icons. |
| D1 | A small SQL database (SQLite) run by Cloudflare. | Posts, pages, tags, users, roles, subscribers, settings, analytics totals, activity log. |
| R2 | File storage, like a hard drive in the cloud, with no fee for downloads. | Images, uploads, export zips, daily database backups. |
| KV | A fast lookup store, good for data that is read a lot and changed rarely. | Site settings cache, redirects for old links, login sessions. |
| Cache (CDN) | Copies of pages kept close to readers. | Makes the reader site load fast and keeps the bill low. |
| Images | Resizes and compresses pictures on the fly. | Right-size images for phones and share previews. Optional at MVP. |
| Queues | A waiting line for jobs that should run in the background. | Syncing subscribers to Resend at a safe speed (Resend allows 10 requests a second), handling Resend's webhooks, imports. |
| Resend (outside Cloudflare, replaces Cloudflare Email Service) | An email sending company with an API. Each owner uses their own Resend account. | Newsletters (as broadcasts), magic-link logins, confirm-your-email messages, bounce and unsubscribe news by webhook. |
| Email Routing | Receives email for your domain and forwards it. | Optional: forwards readers' replies to the newsletter to the owner's inbox. |
| Cron Triggers | Runs a job on a timer. | Publishes scheduled posts, runs daily backups, checks D1 and Resend still agree, cleans old data. |
| Durable Objects | A tiny always-correct worker for one thing at a time. | Keeps a big newsletter send from going out twice. Also runs each AI agent's memory. |
| Workflows | Long jobs with many steps that survive restarts. | Imports from WordPress and Substack, long research runs. |
| Workers AI | AI models run by Cloudflare, paid per use. | Cheap default model for the helper agents, and turning text into numbers for search. |
| AI Gateway | One door for all AI calls, with logs, limits and caching. | Lets owners bring their own Claude or OpenAI key, and caps AI spending. |
| Vectorize | A database for "meaning" search. | Lets the research agent find your own past posts on a topic. Can wait until after MVP. |
| Agents SDK | Cloudflare's toolkit for building AI agents and MCP servers on Workers. | The helper agents and the MCP door for outside agents. |
| Turnstile | A free, privacy-friendly "are you human" check. | Stops bots on the subscribe form and login. |
| Web Analytics | Cloudflare's own free, cookieless visitor counts. | Backup option. AltPress counts its own views in D1 so the owner keeps the data. |

Prices and limits on this page were read on Cloudflare's own docs: [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/), [D1 limits](https://developers.cloudflare.com/d1/platform/limits/), [R2 pricing](https://developers.cloudflare.com/r2/pricing/), [Email Service pricing](https://developers.cloudflare.com/email-service/platform/pricing/), [Email Service limits](https://developers.cloudflare.com/email-service/platform/limits/), [Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/).

## What it costs to run each month

**With Resend, a blog with up to 1,000 subscribers can still run for $0 to $5 a month. Past 1,000 subscribers, Resend's price per contact becomes the biggest cost.** Each owner pays Cloudflare and Resend directly; AltPress takes nothing.

| Site size | Cloudflare | Resend | Total per month |
|---|---|---|---|
| Hobby: blog only, a few reader logins | Free | Free (under 100 login emails a day) | $0 |
| Small: 1,000 subscribers, weekly newsletter | Free, or Paid at $5 if pages need more computer time | Free marketing (1,000 contacts) + free transactional | $0 to $5 |
| Medium: 5,000 subscribers | Paid, $5 | Marketing Pro, $40 | about $45 |
| Growing: 10,000 subscribers, weekly | Paid, $5 | Marketing Pro, $80 | about $85 |
| Large: 50,000 subscribers | Paid, about $5 | Marketing Pro $250, plus transactional Pro $20 if logins pass 3,000 a month | about $255 to $275 |

**Resend against Cloudflare Email Service, same 10,000 subscribers:**

- **Weekly newsletter (about 40,000 emails):** Cloudflare about $18, Resend about $85. Resend costs more.
- **Daily newsletter (about 300,000 emails):** Cloudflare about $109 ($5 plan + 297,000 extra emails at $0.35 per 1,000), Resend still $85. Resend costs less.

So paying per contact suits writers who send often, and paying per email suits writers who send rarely. Resend also removes the unknown daily cap and gives a ready-made preference page, topics and delivery reports.

**Why the Cloudflare part stays small:**

- The $5 Workers Paid plan includes 10 million requests, 5 GB of D1 database, KV and Durable Objects use. A small blog will not come close to these.
- R2 gives 10 GB of file storage free each month and charges nothing when readers download images.
- AI: Workers AI gives 10,000 "Neurons" (Cloudflare's unit of AI work) free every day, then $0.011 per 1,000. A mid-size model (Mistral Small 3.1) costs $0.35 per million tokens (word pieces) read and $0.56 per million written, so one research brief costs around one US cent. This is my estimate from the listed prices, not a tested number.

**One trap:** Resend's free transactional plan stops at 100 emails a day. A post that goes viral and brings 300 sign-ups in a day would need 300 confirm emails, so busy sites need transactional Pro at $20 a month.

**What I could not check:**

- Whether unsubscribed contacts still count toward Resend's contact limit. If they do, AltPress should delete them from Resend and keep the record only in D1.
- Whether Resend adds the one-click unsubscribe header (which Gmail and Yahoo require for bulk mail) to broadcasts by itself. The docs say Resend handles the unsubscribe flow, but don't name the header.
- Whether pages render inside Cloudflare's free plan's 10 ms of computer time per visit. We will only know once the app is built.
- Domain name cost and Stripe's fees. R2 storage goes from $0.015 to $0.0185 per GB on 1 January 2027, which only matters past the free 10 GB.

Prices read on Cloudflare's and Resend's own pages on 2026-12-13.

## Which AI agents to ship first

**Ship two agents first: the Newsletter writing agent and the Research agent.** They help with the one thing every AltPress user does every week, writing, and they cannot hurt anyone because they only make drafts.

1. **Newsletter writing agent.** It turns a finished post into an email version, offers three subject lines and a preview line, and writes short posts for X, LinkedIn and Instagram. It also suggests the SEO title, description and tags. Why first: it saves time on every single post, and it is easy to show in a demo.
2. **Research agent.** You give it a topic or a link. It searches the web, reads the pages, and puts a short brief with sources and an outline into a new draft. Why second: it fits writers and journalists, and you already built research agents for your own work, so you know what good output looks like.

**Rules for both:**

- They only create or edit drafts. Publishing and sending stay with a person.
- Every claim in a research brief carries its source link, so the writer can check it.
- Owners pick the AI: Cloudflare's own cheap models by default, or their own Claude or OpenAI key through AI Gateway.
- Each run has a spending cap the owner sets.

**Why the other two wait:**

- **CRM agent:** useful, but only once a writer has sponsors and deals to track. It needs its own screens (contacts, deals, stages). Your Creator CRM Agent plan can become this later.
- **Sales and marketing agent:** it emails strangers. Cold email from the same domain as the newsletter can get the domain marked as spam and hurt newsletter delivery. It also needs outside data sources. Build it after email sending is proven.

## Risks and open questions

**Moving email to Resend removes the unknown daily sending cap, but makes AltPress depend on one outside company and makes big lists cost more.** The table lists that and the other open questions.

| Risk or question | Why it matters | What I suggest |
|---|---|---|
| Relying on Resend | If Resend changes prices or blocks an account, every AltPress newsletter on it stops. | Keep D1 as the master copy of subscribers, so a list can move anywhere. Build the email code behind one small "sender" layer, so another provider (or another sending service) can be added later. |
| Resend cost on big lists | 10,000 subscribers cost $80 a month on Resend, against about $13 in email fees on Cloudflare for a weekly send. | Show owners their expected Resend bill in the dashboard. Remove bounced contacts from Resend quickly. |
| Free transactional limit | Resend's free plan sends 100 login and confirm emails a day. A viral day can pass that. | Warn the owner when they near 100 a day; suggest transactional Pro ($20). |
| Keeping D1 and Resend in step | Two copies of the list can drift apart if a webhook is missed. | Process webhooks through a Queue, and run a nightly check that compares both. |
| Losing the encryption key | Without the master key, stored Resend keys and IDs can't be read. | Setup tells the owner to save the master key in a password manager. If lost, paste the Resend key again and re-read IDs from Resend. |
| Spam and privacy laws | Newsletters must follow anti-spam and data laws (CAN-SPAM in the US, GDPR in Europe, the DPDP Act in India). Resend may also pause accounts with over 4% bounces or 0.08% spam complaints. | Double opt-in, one-click unsubscribe, sender address in every email, and a data-export button for readers. |
| Paid subscriptions | Payments need Stripe (or Razorpay for India), which is outside Cloudflare. Fees, tax and country support differ. | Keep it out of the MVP. Money goes straight to the writer's own Stripe account; AltPress takes no cut. Decide Stripe vs Razorpay first. |
| D1 size limit | One D1 database holds up to 10 GB and handles one request at a time. | Fine for one publication. Store daily view totals, not every single visit. |
| Hard to self-host for non-tech writers | They now need a Cloudflare account, a Resend account, a domain and two keys. | Make the setup command do everything it can and explain each step. Decide whether to also offer a paid hosted version. |
| Updates across many installs | Every self-hosted site must update its database safely. | Version every database change and test updates on a copy before they run. |
| Agents doing harmful things | A web page could trick the research agent, or an agent key could leak. | Agents only make drafts, every key has limits, a person approves publishing and sending, and every action is logged. |
| Open-source licence | Decides whether others can sell a closed copy of AltPress. | Choose between AGPL (copies must stay open) and MIT (anyone can do anything). |
| Tech choices to settle | An earlier plan used SvelteKit with Drizzle (a tool that talks to the database). The tech stack doc now proposes Astro, React and Hono, still with Drizzle. | Confirm the framework before building; it affects themes and plugins later. |

## Suggested build order

**Build the plain blog and newsletter first, then open the agent door, then add the two agents on top.** Each step ends with something you can use.

1. **Base:** setup command, database tables, owner login by magic link, staff roles, settings.
2. **Write and publish:** editor, images, drafts and scheduling, reader site, default theme, SEO basics, custom domain.
3. **Newsletter:** subscribe form with double opt-in, subscriber list, connect Resend (domain, topics, webhook), encrypted storage of Resend keys and IDs, send a post as a Resend broadcast, sync unsubscribes and bounces back from Resend.
4. **Move in and move out:** Substack and WordPress importers, old-link redirects, full export, daily backups.
5. **Agent door:** public API, MCP server, agent keys with limits, approval step, activity log, llms.txt.
6. **First two agents:** Newsletter writing agent, then Research agent.
7. **Polish and open beta:** email stats, update command, docs, then invite a few writers to try it. First-party analytics come after this (D-141).

**Right after MVP:** paid subscriptions, welcome emails, site search, then the CRM agent.

