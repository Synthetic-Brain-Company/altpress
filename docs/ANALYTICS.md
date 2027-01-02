# AltPress analytics plan

Repo copy of the Claude Doc "AltPress analytics plan" (revision 15), copied on 15 Dec 2026. The pictures stay in the Claude Doc and are named below in italics where they sit. **(proposed)** From now on this file is the master: change it here, in the same PR as the code, and keep the Claude Doc only as history.

**Status (31 Dec 2026):** not built, and moved to after the MVP (D-141). Only delivery numbers per issue (D-086) and link clicks per issue (D-091) exist. Everything below is the plan for later.

Until this is built, an owner can add Google Analytics or Tag Manager on Settings > Site code (D-142). Those are Google's scripts, not ours, so the rules below do not cover them.

The privacy rules in this file are hard rules. They are repeated in `CLAUDE.md` > Hard rules 4 and checked by `pnpm test:privacy`.

Lines written as "you" or "I suggest" are notes from the planning stage to Mridu. A choice is settled only when it says Mridu confirmed it, or when it is marked confirmed in `docs/DECISIONS.md`.

---

## Summary

AltPress should run its own tracking on each writer's own domain and show every subscriber as one timeline, with an Attention Score as the main number. Opens become a weak hint. Reading time, finished reads and real (verified) clicks become the strong signals.

The main choices:

- **Our own open pixel and link redirect.** Resend's open and click events carry no device or IP details, so from them alone we can't tell Apple's automatic opens or security-scanner clicks from real people. Our own pixel and redirect can.
- **Resend webhooks stay for delivery facts:** sent, delivered, delayed (soft bounce), bounced (hard bounce), complained, failed and suppressed.
- **One site script, no cookies.** It measures active reading time, how far down a post the reader got, and whether they finished. Anonymous visitors are counted with a daily-rotating hash.
- **Attention is the headline.** Each post gets attention minutes, a read ratio and a drop-off map. Each subscriber gets a 0 to 100 Attention Score and a tier, such as Core, Regular, Skimmer, Drifting, Asleep or Unknown.
- **Three views of the same data:** by post, by person and over time. This is the "3D" view.
- **Storage:** events go through Cloudflare Queues into D1, which holds 90 days of raw events and daily totals. Older raw events move to R2. For a 5,000-subscriber site this costs nothing extra on top of the $5 Workers Paid plan (estimate below).
- **Two levels of consent.** Anonymous stats are always on. Reader-level tracking (the personal timeline and score) is only for subscribers who tick a box saying yes.

> **Built so far (D-171):** the site script (about 1 KB, written into each reader page, no cookie, no storage), the page view and ping doors (`/e/v`, `/e/p`), `site_views` with 90-day keeping, and the Analytics screen for the website half. It writes straight to D1 (the direct-write mode below) and counts a visitor once for each day. It sends no reader id: level-2 readers join in PR 15. **Not built:** the queue and consumer, the daily job, reports for each post, and the email tabs of the screen.
> **Built so far (D-092, D-093):** the level-2 question on the confirm page, saved as a consent record with the time and the wording version, and a preferences page where a reader says yes or no later. Nothing uses the answer yet. **Built so far (D-091):** link clicks, counted for each issue (not for each reader) through `/e/c/{issue}/{n}`, with bot rules 2 and 3 below. **Not built:** the open pixel (it needs level-2 consent, so it waits for the consent piece), personal tokens, the hidden trap link, the landing-page check (rule 4), the site script, queues and the daily job.

## What Resend gives, and what is missing

Resend tells us what happened to each email on its way to the inbox. It says almost nothing about the person reading it. Its webhook events ([event types](https://resend.com/docs/dashboard/webhooks/event-types.md)) are:

| Resend event | Plain meaning | What AltPress does with it |
|---|---|---|
| email.sent | Resend accepted the email | Marks the send on the timeline |
| email.delivered | The reader's mail server took it | Counts as delivered |
| email.delivery_delayed | A temporary problem; Resend will retry | Counts as a soft bounce |
| email.bounced | The mail server refused it for good | Counts as a hard bounce; the address stops getting mail |
| email.complained | The reader marked it as spam | Stops mail and flags the person |
| email.failed | Not sent because of an error | Shows as an error for the writer |
| email.suppressed | Resend blocked the address | Stops mail |
| email.opened, email.clicked | An open or a click | Not used for attention (see below) |
| contact.created / updated / deleted, contact.topics.updated | List changes | Kept on the timeline |

What is missing, and why we build our own layer:

- **No device or IP on opens and clicks.** The [opened payload](https://www.resend.com/docs/webhooks/emails/opened.md) holds the email id, recipient, subject and tags, but no device, browser or network. So Apple's automatic opens and security-scanner clicks look the same as a real reader.
- **No soft-bounce history.** Resend reports each delay. AltPress keeps a count per person: 3 soft bounces in 30 days marks the address "at risk".
- **Nothing after the click.** Resend stops at the redirect. It can't see whether the reader read the post, for how long, or came back later.
- **No story across emails.** Each event stands alone. The timeline ties them to one person over months.
- **Resend's own tracking is off by default and has a cost.** Resend's [tracking docs](https://resend.com/docs/dashboard/domains/tracking.md) warn that open tracking can hurt inbox placement and suggest keeping it to the broadcast domain. We switch Resend's own open and click tracking off for AltPress domains, so links aren't wrapped twice, and use ours instead.

## What we can and can't measure

Open counts are no longer a fair measure of reading, and click counts are full of robots. AltPress should say this plainly in the product and label each number by how much to trust it.

| Signal | What goes wrong | What AltPress does |
|---|---|---|
| Opens from Apple Mail | Since iOS 15 (20 September 2021), Apple's Mail Privacy Protection loads every image through Apple's servers, often before the person reads, if they ever do ([Twilio](https://www.twilio.com/en-us/blog/insights/apple-mail-privacy-protection)). | Our pixel sees the request details. Opens from Apple's proxy are logged as "machine opens" and never count as attention. |
| Opens from Gmail | Gmail loads images through Google's proxy and caches them. The first open on a device is counted, repeat opens are not, and location is hidden ([Litmus](https://www.litmus.com/blog/gmail-adds-image-caching-what-you-need-to-know)). Some loads happen before a real read ([Suped](https://www.suped.com/knowledge/email-deliverability/troubleshooting/how-does-gmails-image-proxy-affect-email-open-tracking-and-what-could-cause-very-fast-opens)). | Counted as a "likely human open", weighted low. |
| Clicks | Company security tools click every link to check it. Omeda found 87.3% of click activity on its platform was non-human in Q1 2026, and 82.4% on newsletters. Gmail clicks were about 90% human, while Outlook and Hotmail were 40% to over 52% bots ([Omeda](https://www.omeda.com/resources/report/bot-clicks-in-email/)). | Only "verified clicks" count (rules below). The rest are kept but shown as "filtered". |
| Reading inside the inbox | Email apps don't run scripts, so there is no way to measure time spent reading an email in the inbox. | Not measured. Reading time comes only from the website and the web version of each email. |
| Forwarded emails | A forwarded copy keeps the original pixel and links, so a friend's open is credited to the subscriber ([Suped](https://www.suped.com/knowledge/email-deliverability/troubleshooting/how-does-gmails-image-proxy-affect-email-open-tracking-and-what-could-cause-very-fast-opens)). | Marked "possible forward" when a second device in another country uses the same link. Not fully solvable. |
| Website visits | Some blockers stop analytics scripts. | The script runs from the writer's own domain, which few blockers target. Some loss remains. |

A click is **verified** when it passes these checks, based on the rules [Omeda](https://www.omeda.com/resources/report/bot-clicks-in-email/) and [beehiiv](https://www.beehiiv.com/support/article/28404633659159.md) describe:

1. It is not on the hidden trap link. Each email carries one link that people can't see. If it is clicked, every click from that network on that email is thrown out.
2. It did not come within 5 seconds of delivery, and not as two clicks within 2 seconds.
3. It did not come from a known scanner browser name or a data-centre network (AWS, Google Cloud, Azure).
4. The page it landed on ran our script and saw a scroll, tap or key press within 60 seconds. This is the strongest test, because most scanners never act like a reader.

What we can't measure reliably, said plainly: whether an Apple Mail user read an email, how long anyone spent on an email inside their inbox, and who read a forwarded copy. Readers who only show machine opens are labelled **Unknown**, not Asleep, so writers don't delete real readers by mistake.

## The subscriber timeline

Every subscriber gets one timeline that starts the moment they sign up and records every email, open, click, visit and read after that. Events close together (within 30 minutes) are grouped into one session, so the writer reads a story, not a log: "Got issue 12, clicked the second link, read the post for 3 min 40 s, then read two older posts."

| Group | Events on the timeline | Where it comes from |
|---|---|---|
| Joining | Subscribed (form, page, referrer, campaign tags), confirmed double opt-in, consent given or withdrawn, topics changed, imported | AltPress signup form and import |
| Email delivery | Sent, delivered, soft bounce, hard bounce, spam complaint, failed, suppressed, unsubscribed | Resend webhooks and AltPress |
| Email reading | Likely human open, machine open, verified click, filtered click, possible forward | AltPress pixel and link redirect |
| Website | Visit (from which email or source), post read with active time, depth and finished or not, return visit | AltPress site script |
| Talking back | Replied to an email, commented, shared, referred someone who signed up | AltPress (replies need inbound email, see open questions) |
| Money | Started paid plan, payment failed, cancelled | Payments, when Razorpay is added |

An example of how one session shows on a profile (made-up data):

| Time | Event |
|---|---|
| 9 Dec, 7:02 PM | Issue 12 delivered |
| 9 Dec, 7:02 PM | Machine open (Apple Mail proxy), not counted |
| 9 Dec, 9:41 PM | Verified click: "Why rents rise" |
| 9 Dec, 9:41 PM | Read "Why rents rise": 3 min 40 s active, reached the end |
| 9 Dec, 9:46 PM | Read 2 older posts, 2 min 10 s active |

The timeline keeps 90 days of full detail in the database and older detail in the archive. Daily totals for each person are kept for as long as they are subscribed, so the score and trend still work after raw events are archived.

## Attention: how attentive each reader is

AltPress measures attention as **active reading seconds**, not time on page. Then it rolls those seconds up into numbers for each post and a score for each person.

### Active reading time

A second counts only when the tab is in front and the reader has scrolled, moved the mouse, tapped or pressed a key in the last 5 seconds. This is the same rule Chartbeat uses for its Engaged Time, which pings every 15 seconds while the reader is active ([Chartbeat](https://help.chartbeat.com/hc/en-us/articles/360045890913)). An open tab left alone stops counting after 5 seconds.

The site script sends a small ping every 15 seconds while the reader is active, and a last one when they leave. Time on one post is capped at 3 times its expected reading time, so a tab left open on a desk can't inflate the numbers.

### Numbers for each post

- **Attention minutes:** total active reading time from all readers. This is the headline number for a post.
- **Average active time:** per reader, shown beside the expected reading time (words ÷ 230 per minute).
- **Depth:** the furthest paragraph each reader saw. AltPress watches paragraphs coming into view, not raw scroll percentage, so a long footer doesn't distort it.
- **Finished reads:** the reader saw the last paragraph and was active for at least half the expected reading time.
- **Read ratio:** finished reads ÷ views. Medium counts a "read" at 30 seconds of reading and shows reads ÷ views ([Medium](https://help.medium.com/hc/en-us/articles/34831991136151)). AltPress shows both: quick reads (30 seconds or more) and finished reads.
- **Drop-off map:** the share of readers still reading at each paragraph. It shows the writer exactly where people stop.

### The Attention Score for each subscriber

Each subscriber gets a score from 0 to 100 based on the last 90 days, with recent actions counting more. An action loses half its weight every 30 days. The points are a starting point to tune after a month of real data.

| Action | Points | Why this weight |
|---|---|---|
| Replied to an email | 15 | The clearest sign of a real relationship |
| Referred someone who signed up | 15 | They vouched for the writer |
| Commented | 12 | Took time to respond in public |
| Finished read on the site | 10 | Read the whole piece |
| Verified click | 6 | Chose to go further |
| Each active reading minute (up to 10 per post) | 1 | Raw attention |
| Likely human open | 2 | Weak, as opens are unreliable |
| Machine open, filtered click | 0 | Not a person |

The points are turned into a score with this formula, where P is the recent points total. It climbs fast at first and flattens near 100, so one very active week doesn't max out the score.

### Tiers

| Tier | Rule | What the writer can do |
|---|---|---|
| Core | Score 75 to 100 | Ask them for feedback, referrals, paid upgrades |
| Regular | Score 40 to 74 | Keep them; nothing to fix |
| Skimmer | Score 15 to 39, opens or clicks but little reading | Test shorter pieces or better first lines |
| Drifting | Score fell by half or more against the 90 days before | Send a "still want these?" note |
| Asleep | No human signal in 90 days, but some signal before that | Ask once, then stop sending (helps inbox placement) |
| Unknown | Only machine opens, never a click or a read | Leave them alone; many are real Apple Mail readers |

## What writers see

AltPress offers eight analytics screens, built around three views of the same events: **by post** (what worked), **by person** (who is paying attention) and **over time** (is it getting better). Competitors offer parts of this: beehiiv has verified clicks, cohort reports and results by signup source ([beehiiv](https://www.beehiiv.com/support/article/14492955466007.md)); Substack shows 0 to 5 activity stars per subscriber based on the last month ([Substack Course](https://substackcourse.com/what-do-the-stars-mean-next-to-substack-subscribers/)); Ghost has a member activity feed of signups and subscription events ([Ghost](https://ghost.org/changelog/activity-feed/)). None of them puts reading time from the website and email events on one person's timeline. That is AltPress's edge.

| Screen | What it shows | The question it answers |
|---|---|---|
| Pulse (home) | Attention minutes this week, engaged readers %, new and lost subscribers, list health, one line on what changed | "Is my publication doing better than last week?" |
| Post report | Email: delivered, human opens, machine opens, verified clicks, filtered clicks, bounces, unsubscribes. Web: views, quick reads, finished reads, read ratio, average active time, drop-off map, sources. Attention over the first 7 days | "Did this piece land, and where did people stop?" |
| Subscriber profile | Attention Score, tier, 90-day trend line, full timeline, topics, signup source, consent status | "Who is this reader and how close are they?" |
| Audience | Tier breakdown, retention by signup month, attention by signup source, best send time by verified clicks and reads (not opens) | "Which readers stay, and where do good readers come from?" |
| Website | Visitors, pages, referrers, countries, devices, active time, which posts bring signups. Cookieless, no personal data | "How is the site doing beyond the newsletter?" |
| Links | Verified clicks per link, filtered clicks per link, which links lead to finished reads | "What do readers actually go and read?" |
| List health | Hard and soft bounces, complaints, suppressed addresses, Asleep and Unknown counts, a suggested clean-up | "Is my list safe to send to?" |
| Live | Readers on the site right now and what they are reading, as counts only | "Is the new post being read right now?" |

Every screen exports to CSV. The same numbers are open to the AltPress API and MCP "agent door", so the Newsletter writing agent can use facts such as "your Core readers finished the housing posts most often" in its drafts.

Charts follow the [AltPress web app design system](../DESIGN.md): Inter type, warm grey surfaces, indigo for data, and teal only where an agent did something. Each number that can be fooled (opens, clicks) carries a small "how sure" label that opens a one-line note.

## How we build it

Four pieces of code do the work, all inside the one Worker per site that the [AltPress tech stack](ARCHITECTURE.md) already plans: a tracking route, a small site script, a queue consumer and a daily job.

Events from email, the website and Resend all enter through the site's Worker, wait in one queue, and land in D1. The daily job scores readers and moves old raw events to R2.

### 1. Pixel and links in each email

- At send time AltPress makes a random token for each subscriber and each email (16 random bytes that mean nothing on their own) and stores it in D1 with the subscriber and the send.
- The pixel is `https://<writer domain>/e/o/<token>.gif` and each link becomes `https://<writer domain>/e/c/<token>/<link id>`. The writer's own domain keeps links on a name readers know.
- With Resend broadcasts, the token goes into a Resend contact property used in the email HTML ([Resend contact properties](https://resend.com/docs/dashboard/contacts/properties.md)). Whether Resend fills a property inside a link or image address needs a test (see open questions).
- Subscribers who did not consent get no pixel, and their links carry only the link id, so clicks count in totals but never against a person.

### 2. Collector routes (/e/...)

- **Open:** logs the time, the browser name and the kind of network (Apple proxy, Google proxy, data centre, other), drops the raw IP at once, and returns a 1×1 image marked "do not cache".
- **Click:** runs the bot rules, logs the click and redirects. For consented readers it adds a signed code valid for 10 minutes, so the site script knows who arrived. The script removes the code from the address bar straight away.
- **Resend webhooks:** arrive at /api/hooks/resend. The signature is checked and repeats are dropped by their Svix id.

### 3. Site script

- About 2 KB, served from the writer's own domain. No cookies and no third parties.
- An anonymous visitor id is a SHA-256 hash of a daily salt, the site id, the IP and the browser name, made at the edge. The salt changes every day, so nobody can be followed from one day to the next.
- A known reader is recognised only after arriving through a consented email link. Their id stays in that tab's session storage until the tab closes. Earlier anonymous visits are never joined to the person.
- It sends a page view, a ping every 15 seconds while active (active seconds and deepest paragraph), a last ping on leaving, and the interaction check for verified clicks.

### 4. Queue and consumer

- Events go into the two queues the tech stack doc already plans: page-views for pixel, click and site events, and webhooks-in for Resend. Queues can deliver a message twice, so each event carries an id and the consumer skips repeats. The consumer takes up to 100 events or waits 5 seconds, applies the bot rules, merges pings into one "read" row per page view, and writes to D1 in one batch.
- Small sites can switch on a direct-write mode that skips the queue and writes to D1 after the response is sent. It is simpler and cheaper, but failed writes are not retried.

### 5. Daily job

- Recomputes Attention Scores, tiers, drop-off maps and cohorts.
- Moves raw events older than 90 days to R2 as compressed monthly files, one file per subscriber per month, then deletes them from D1.

### Main D1 tables

## Where the data lives, and what it costs

D1 holds the timeline and the daily totals, R2 holds the archive, and a Queue sits in front. For a 5,000-subscriber site this adds nothing to the $5 Workers Paid plan. At 50,000 subscribers it adds about $2 a month. These are estimates from Cloudflare's published prices, read on 14 December 2026.

| Option | Good for | Limits that matter | Price on Workers Paid |
|---|---|---|---|
| [D1](https://developers.cloudflare.com/d1/platform/pricing/index.md) | Timeline, daily totals, scores (exact data, SQL) | 10 GB per database ([limits](https://developers.cloudflare.com/d1/platform/limits/index.md)) | 25 billion rows read and 50 million rows written a month included, then $0.001 and $1.00 per million; 5 GB storage included, then $0.75 per GB-month |
| [Queues](https://developers.cloudflare.com/queues/pricing/) | Taking in bursts, batching writes, retries | One message is usually 3 operations (write, read, delete) | 1 million operations a month included, then $0.40 per million |
| [Analytics Engine](https://developers.cloudflare.com/analytics/analytics-engine/pricing) | Anonymous page counts on very busy sites | Kept 3 months only ([limits](https://developers.cloudflare.com/analytics/analytics-engine/limits)); counts can be sampled, so never for a person's timeline | 10 million data points written included, then $0.25 per million. Not billed yet |
| [Pipelines](https://developers.cloudflare.com/changelog/post/2026-05-11-pipelines-pricing-announced/) to R2 | Big exports to Parquet or Iceberg files for outside tools | Extra moving part for self-hosters | 50 GB a month included; $0.06 per GB for Parquet output after that. Not billed yet |
| R2 | The archive: raw events after 90 days | Not a query engine on its own | Cheap object storage; archive files are small |

Analytics Engine is tempting because it is cheap, but it keeps data for 3 months and may sample it. A writer needs every event for a person, and history for more than 3 months. So it is optional and only for anonymous counts.

### Cost estimate

Assumptions: 2 emails a week (about 8.7 a month), opens on 60% of deliveries (counting machine opens), clicks on 10% (counting bots), and about 5 queue messages per page view (the view, pings and the last ping).

| Site size | Events a month | Queue cost | D1 cost | Extra on top of $5 |
|---|---|---|---|---|
| 1,000 subscribers, 6,000 page views | about 45,000 | $0 (within 1 million operations) | $0 | $0 |
| 5,000 subscribers, 30,000 page views | about 225,000 | $0 (about 675,000 operations) | $0 (about 100 MB kept) | $0 |
| 50,000 subscribers, 300,000 page views | about 2.2 million | about $2.30 (about 6.7 million operations) | $0 (about 1 GB kept) | about $2.30 |

The 90-day window keeps D1 far under its 10 GB limit even at 50,000 subscribers. Resend's own price for sending is separate and is covered in the [AltPress MVP plan](PRD.md).

## Privacy and consent

AltPress should ask every subscriber before tracking them as a person, wherever they live. One rule for everyone is simpler to build and safer than working out each reader's country. Each writer runs their own AltPress, so the writer is responsible for the data; AltPress gives them the tools. This section is a plan, not legal advice.

### Two levels

| Level | What it covers | Consent |
|---|---|---|
| 1. Anonymous and service | Cookieless site stats with the daily hash; post totals; delivery facts needed to run the list (delivered, bounced, complained, unsubscribed) | Not asked. No profile of a person is built |
| 2. Reading insights | Personal pixel, personal click tracking, linking site reading to the person, timeline, Attention Score | A separate, unticked box at signup, for example: "Let [publication] see which emails you open and what you read, so it can send you better writing." A link in every email footer turns it off |

AltPress stores each consent with the time, the wording version and the level, so the writer can prove it later. Subscribers who say no still get every email. Their emails carry no pixel and no personal link codes.

### What the rules say

- **France and the EU.** France's data regulator, the CNIL, adopted a recommendation on email tracking pixels on 12 March 2026 and published it on 14 April 2026. Pixels used to measure opens for content or campaign performance need prior consent. Narrow exceptions cover security, and open tracking only to adjust how often to send or to stop mailing inactive people ([Covington](https://www.insideprivacy.com/data-privacy/cnil-publishes-recommendation-on-email-tracking-pixels/)). The recommendation is not binding, but the CNIL cites its guidance when it fines companies, and it covers newsletters ([Freshfields](https://www.freshfields.com/en/our-thinking/blogs/technology-quotient/france-tech-law-insights-2-email-tracking-pixels-what-the-cnils-guidance-me-102o6ot)). It also says to treat no answer as a no, and to offer an easy way out in each email, much like unsubscribe.
- **India.** The DPDP Act was passed on 11 August 2023, and its Rules were notified on 14 November 2025 with an 18-month phase-in ([PIB](https://pib.gov.in/PressReleasePage.aspx?PRID=2190655)). Counting from the notification, that ends around May 2027; this end date is our reading, not stated in the source. Consent must come with a clear notice of the purpose and can be withdrawn at any time. Requests to see, correct or erase data must be handled within 90 days.

### Built-in tools for writers

- **Retention setting:** raw events 90 days in D1; archive kept 13 months by default, then deleted. Daily totals stay while the person is subscribed.
- **Erase:** deleting a subscriber removes their D1 rows at once. Each person's archive files are encrypted with their own key, and deleting the key makes the archive unreadable without rewriting any files.
- **Export:** a subscriber can get their own timeline as a file, and the writer can download it for them.
- **No outside trackers:** the script, pixel and links all run on the writer's domain. Nothing is shared or sold.
- **Settings text:** AltPress ships a plain-language notice and consent wording that writers can edit.

## What ships first

The MVP ships the timeline, honest email numbers and reading time, because those need the tracking built from day one. The score, tiers and deeper reports come next, once there is real data to tune them on.

| Phase | What ships | Why then |
|---|---|---|
| MVP, with the newsletter | Resend webhooks; own pixel and link redirect; human, machine and filtered labels with bot rules 1 to 3; cookieless site stats; active reading time, depth and finished reads; post report; subscriber timeline; list health; consent levels; Queue, D1 and the 90-day archive to R2 | Data collected from day one can't be collected later |
| Phase 2 | Attention Score and tiers; drop-off map; verified-click check on the landing page (rule 4); Audience screen with cohorts and source quality; best send time; Live screen; analytics through the API and MCP for agents | Needs a few weeks of data to set the weights |
| Phase 3 | Optional Analytics Engine for very busy sites; Pipelines export to Parquet or Iceberg; early warning for readers starting to drift; subject line tests; paid conversion by post and by source | Only matters at larger sizes or once payments are live |

## Open questions for Mridu

- Resend broadcasts: can a contact property be placed inside a link and an image address? This needs a quick test. If not, AltPress sends through Resend's batch sending instead, and the Resend cost in the MVP plan may change.
- Consent: ask every subscriber (recommended), or only readers in the EU and India?
- Replies: should replies count toward attention? It needs inbound email set up for each writer's domain.
- Score weights: are the starting points right, or should comments or replies count for more?
- Archive: is 13 months the right default before old raw events are deleted?
- Writer view: should writers see each reader's name beside their score, or only tiers and counts? Names are more useful; tiers only feel more private.

## Sources

All pages read on 14 December 2026.

- [Resend: webhook event types](https://resend.com/docs/dashboard/webhooks/event-types.md)
- [Resend: email.opened payload](https://www.resend.com/docs/webhooks/emails/opened.md)
- [Resend: open and click tracking](https://resend.com/docs/dashboard/domains/tracking.md)
- [Resend: contact properties](https://resend.com/docs/dashboard/contacts/properties.md)
- [Twilio: Apple Mail Privacy Protection](https://www.twilio.com/en-us/blog/insights/apple-mail-privacy-protection)
- [Litmus: Gmail image caching](https://www.litmus.com/blog/gmail-adds-image-caching-what-you-need-to-know)
- [Suped: Gmail image proxy and very fast opens](https://www.suped.com/knowledge/email-deliverability/troubleshooting/how-does-gmails-image-proxy-affect-email-open-tracking-and-what-could-cause-very-fast-opens)
- [Omeda: bot clicks in email](https://www.omeda.com/resources/report/bot-clicks-in-email/)
- [beehiiv: Verified Clicks](https://www.beehiiv.com/support/article/28404633659159.md)
- [beehiiv: Subscribers Report](https://www.beehiiv.com/support/article/14492955466007.md)
- [Chartbeat: engagement tracking](https://help.chartbeat.com/hc/en-us/articles/360045890913)
- [Medium: story stats page](https://help.medium.com/hc/en-us/articles/34831991136151)
- [Substack Course: what the subscriber stars mean](https://substackcourse.com/what-do-the-stars-mean-next-to-substack-subscribers/)
- [Ghost: activity feed](https://ghost.org/changelog/activity-feed/)
- [Cloudflare D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/index.md) and [D1 limits](https://developers.cloudflare.com/d1/platform/limits/index.md)
- [Cloudflare Queues pricing](https://developers.cloudflare.com/queues/pricing/)
- [Cloudflare Analytics Engine pricing](https://developers.cloudflare.com/analytics/analytics-engine/pricing) and [limits](https://developers.cloudflare.com/analytics/analytics-engine/limits)
- [Cloudflare Pipelines pricing](https://developers.cloudflare.com/changelog/post/2026-05-11-pipelines-pricing-announced/)
- [Covington: CNIL recommendation on email tracking pixels](https://www.insideprivacy.com/data-privacy/cnil-publishes-recommendation-on-email-tracking-pixels/)
- [Freshfields: what the CNIL guidance means](https://www.freshfields.com/en/our-thinking/blogs/technology-quotient/france-tech-law-insights-2-email-tracking-pixels-what-the-cnils-guidance-me-102o6ot)
- [PIB: DPDP Rules 2025](https://pib.gov.in/PressReleasePage.aspx?PRID=2190655)

