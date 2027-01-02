# AltPress web app screens

Repo copy of the Claude Doc "AltPress web app screens" (revision 14), copied on 15 Dec 2026. The pictures are saved as pages in [`docs/screens/`](screens/README.md), with an index of which page shows which screen. They are also named below in italics where they sit. **(proposed)** From now on this file is the master: change it here, in the same PR as the code, and keep the Claude Doc only as history.

Every screen in the dashboard, with the rules every screen follows. The sample publication "Small Print" by Kavya Menon is made up. Never use real writers or readers in screens, seed data or tests.

Lines written as "you" or "I suggest" are notes from the planning stage to Mridu. A choice is settled only when it says Mridu confirmed it, or when it is marked confirmed in `docs/DECISIONS.md`.

---

The AltPress web app has 22 screens in its first version, grouped around five jobs: write, send, know your readers, work with agents, and own your data. Each screen below has its purpose, what sits on it, why it is built that way, which real products it learns from, and a picture in light and dark.

Every screen uses the [AltPress web app design system](../DESIGN.md): Inter only, warm grey surfaces, indigo for the writer's own actions and teal for anything an agent did. The features come from the [MVP plan](PRD.md), the [AI agents doc](AI_AGENTS.md) and the [analytics plan](ANALYTICS.md).

The sample publication in every picture is made up. It is called Small Print, a weekly letter on money, cities and policy in India, written by Kavya Menon, with 4,210 subscribers. No name, post or number in the pictures is real data.

## What the research found

The best writing tools open on what needs the writer today, keep sending to one careful review step, and keep numbers one click away rather than on every screen. AltPress takes those three habits and adds one thing none of them have yet: a clear place where agents ask before they act.

| Product | What it does well | What AltPress takes from it |
|---|---|---|
| [Buttondown](https://buttondown.com/changelog/2025-08-20) | In August 2025 it replaced a home page that mirrored its database tables with a home of to-dos and suggestions, because people opening the app want to know what needs them. | Home opens on "needs you" items (approvals, a failed send, a draft due), then the week's numbers. |
| [Substack](https://on.substack.com/p/dashboard) | Home shows three 30-day numbers (subscribers, views, open rate), the latest post's results, drafts and recent posts. Post stats sit behind each post's menu. | Three to four headline numbers only, the latest send's result on Home, and a full report one click from each post. |
| [Ghost](https://ghost.org/help/dashboard/) | Analytics in one area with tabs (Overview, Web traffic, Newsletters, Growth, Locations), one date range at the top right, sections that appear only when they apply. | One Analytics area with tabs, one shared date range, and no empty money charts until paid plans exist. |
| [beehiiv](https://www.beehiiv.com/support/article/31813557023255-options-on-the-review-page-of-the-post-flow) | Sending runs Compose, Audience, Email, Web, Review. The Review page sums up audience, subject and schedule, offers a test email, and blocks sends that would fail. | The publish drawer ends on a summary that says exactly who gets what and when, with checks that stop a broken send. |
| [Kit](https://help.kit.com/en/articles/2934648-creating-sending-and-publishing-broadcasts) | One page to choose "send email", "publish to web" or both. The final button names the action, such as "Schedule email & post". | The final button repeats the action and the count: "Schedule for 4,210 readers". |
| [Linear](https://linear.app/docs/triage?noRedirect=1) | Triage gives each incoming item four fast choices with keys: Accept (1), Decline (2), Duplicate (3), Snooze (H). The [Inbox](https://linear.app/docs/inbox.md) moves with J and K. | Approvals works like triage: Approve, Edit first and Reject, each with a key, moving down the list with J and K. |
| [Microsoft's 18 guidelines for human-AI interaction](https://www.microsoft.com/en-us/research/blog/guidelines-for-human-ai-interaction-design) | Distilled from over 150 recommendations. Among them: make clear what the system can do, make it easy to correct, show why it acted, give global controls. | Each agent screen says what the agent may and may not do, every agent draft shows its sources and reasons, and one switch pauses all agents. |
| [Buttondown subscriber list](https://docs.buttondown.com/subscriber-dashboard) | Columns can be chosen, including source, UTM tags, open rate and click rate. | The subscriber table has a column picker, with signup source and how often each reader finishes a post shown by default. |

What none of them do yet, and AltPress should: show every agent action in one approval queue with the full text and audience, label which numbers can be fooled (machine opens, scanner clicks), and keep export and API keys in plain sight because ownership is the promise.

## Screen map

Every visit starts on Home, which shows what needs you today. From there the side menu leads to five groups of screens. Sign in and the setup wizard come before Home, and the wizard shows only on the first visit.

## Rules every screen follows

These rules come from the design system and from the research above. If a screen breaks one of them, the screen is wrong, not the rule.

1. **One main button per screen.** It is indigo and it says exactly what will happen, for example "Schedule for 4,210 readers". Every other button is plain or quiet. A writer should never have to guess which button sends.
2. **Labels in sentence case.** No all-caps labels anywhere. Small grey labels above groups are fine, but they read like normal words.
3. **Teal means an agent did it.** Anything an agent wrote or changed has a small teal mark and a thin teal bar on its left side. Indigo is for things the writer does. The two never swap.
4. **Agents never publish, send or delete.** They make drafts and suggestions. A person approves each one on the Approvals screen, in the editor or on the phone. The approval card always has the same three buttons in the same order: Approve, Edit first, Reject.
5. **Every status has a word, not only a colour.** Pills show an icon and a word, such as "Scheduled" or "Needs you". This helps people who cannot see colour well, and it works in both themes.
6. **Keys for the busy parts.** The posts list, the editor and Approvals can be used from the keyboard. J and K move, A approves, E edits, R rejects, and the slash key opens the block menu in the editor. Each key is shown on screen where it works.
7. **Numbers you can trust.** Open counts leave out the automatic opens that Apple Mail makes, and click counts leave out clicks from bots. Each chart says this in a short note, so the writer knows why the numbers may be lower than on other tools.
8. **Two themes, same layout.** Every screen works in light and dark. Only colours change. The preview of an email or of the public site always stays light, because that is how most readers will see it.
9. **The sample content is made up.** Kavya Menon, Small Print, the readers and every number in the pictures are invented to make the screens feel real. Real products are named only as the place an idea came from.
10. **Plain words.** Buttons, notes and errors use short, everyday words. An error says what went wrong and what to do next, for example "Your domain is not verified yet. Add these two records, then press Check again."

## The screens, one by one

Each screen below has a short note on what it is for, what is on it, why it looks the way it does, and which real products gave us the idea. The pictures come after the words, light theme first and dark theme second. Everything in them, from Kavya Menon and Small Print to every reader and number, is made up.

The screens follow the order on the map: first the way in, then Home, then the five groups. Three of the 25 sections show a state or a view, not a new screen: the sign-in link page, the empty posts list and the phone.

### 1. Sign in

Writers sign in with a link sent to their email, or with a passkey. There is no password to forget or to leak. The page shows the name of the publication and its domain, so a writer with two sites knows which one they are opening.

The page is almost empty on purpose. It has one field and one main button. A small line at the bottom says the site runs on the writer's own Cloudflare account and that AltPress is open source, because that is the first promise we make.

Ideas from: Substack and Ghost, which both sign people in with an email link.

*Picture in the Claude Doc: Sign in, light theme*

*Picture in the Claude Doc: Sign in, dark theme*

### 2. Sign-in link sent

This is the page after the writer asks for a link. It says where the link went, that it works once and lasts 15 minutes, and gives a button to open their mail. There is also a way back if the address was wrong.

We added this state because a blank "check your email" page leaves people unsure. Saying how long the link lasts stops them from asking for three more.

*Picture in the Claude Doc: Sign-in link sent, light theme*

*Picture in the Claude Doc: Sign-in link sent, dark theme*

### 3. Setup wizard

The wizard shows only on the first visit. It has five steps in a list on the left: name the publication, connect the domain, connect Resend, bring old posts, and meet the agents. The picture shows step 3, Resend, with three numbered actions and a green note once the key works.

Each step says why it matters in one sentence. If the domain is on Cloudflare, AltPress offers to add the email records with one click. A writer can skip any step and finish it later from Home.

Ideas from: Buttondown's setup to-dos, which stay on the dashboard until they are done.

*Picture in the Claude Doc: Setup wizard, step 3, light theme*

*Picture in the Claude Doc: Setup wizard, step 3, dark theme*

### 4. Home

Home answers one question: what needs me today? A short greeting says what goes out next and to how many people. Under it, four numbers show the list size, attention this week, finished reads and how well the last email was delivered.

The biggest part of the page is "Needs you". It lists things only the writer can do, such as an issue the newsletter agent drafted, or a research pack that is ready. Each item has one button. Items that AltPress already handled, such as bounced addresses, say so, so the writer does not worry. On the right are the setup steps still open and a short report on the last send.

We put tasks above charts because a writer opens the app to do something, not to study numbers.

Ideas from: Buttondown's to-do list on its home page, and Substack's dashboard, which puts the latest post's results first.

Built so far (D-163): four tiles (Subscribers, Published, Waiting for your OK, Delivered for the last send, each with a note line) and a "Last send" card with the delivery numbers and link clicks. Not built: attention minutes, finished reads and the small charts (they need analytics).

*Picture in the Claude Doc: Home, light theme*

*Picture in the Claude Doc: Home, dark theme*

### 5. Posts list

All posts in one table: title, status, date, where it goes (site, email or both), tags, views and attention. Tabs at the top filter by drafts, scheduled and published, and there is a search box and filters for tag, category, author and email. (Tag and category filters are built.)

Sample content (D-151): while the site has sample posts, a box under the title says "Your site has 5 sample posts and pages." with a "Remove them" button. It asks for a yes before it deletes anything, and Home shows the same box. Each sample row has a "Sample" badge with an icon and the word. The badge is grey, never teal or indigo.

Status pills have an icon and a word. Only the first tag shows, with "+2" for the rest, so rows stay one line high. The writer can pick which columns to see. J and K move between rows, like in the approvals screen.

Ideas from: the post lists in Ghost and WordPress, with fewer columns by default.

*Picture in the Claude Doc: Posts list, light theme*

*Picture in the Claude Doc: Posts list, dark theme*

### 6. Posts list with no posts yet

A new writer sees a friendly empty state instead of an empty table. It offers two ways to start: write a post, or import posts from Substack or WordPress. A small tip says Ctrl K opens search from anywhere.

An empty table looks broken. An empty state that names the next step gets people moving.

*Picture in the Claude Doc: Posts list with no posts, light theme*

*Picture in the Claude Doc: Posts list with no posts, dark theme*

### 7. Editor

The editor is a clean page with the title, a subtitle and the text, and nothing else in the way. The top bar shows that the post is saved, with Preview and Publish buttons. The slash key opens a block menu for headings, images, embeds and agent actions.

On the right is a side panel with three tabs: Post, Research and SEO. The picture shows a research pack from the Research agent, with key facts, their sources and one claim it could not confirm. When the writer inserts agent text, it shows a teal bar until a person edits it, so it is always clear which words came from an agent.

Ideas from: Ghost's editor and its slash menu, and Substack's simple writing page.

Built so far (D-165): the side panel with its three tabs. Post has the word count and reading time, the address, tags, category, cover picture and author. Research has the packs. SEO has the email subject and preview text and the search title and description. It sits beside the text on a wide screen and fills the screen on a phone. Not built: the Preview button for drafts, word count goals, post history, and agent actions in the "/" menu.

*Picture in the Claude Doc: Editor with a research pack, light theme*

*Picture in the Claude Doc: Editor with a research pack, dark theme*

### 8. Publish drawer

Pressing Publish opens a drawer from the right, over the editor. It asks three plain questions: where does it go (site and email, site only, or email only), who gets the email (everyone, or a topic), and when (now or a set time). Under that is a list of checks: subject line set, test email sent, all links open, and a warning for a claim the Research agent could not confirm.

The main button names the action and the number of people, for example "Schedule for 4,210 readers". A short line says until when the writer can still unschedule it. We wanted the last moment before sending to feel calm and clear, with no surprises after.

Ideas from: beehiiv's review step before sending, Kit's send button that names the audience, and WordPress's checks before publishing.

Built so far (D-081): a small panel on a live post, with the reader count, "now" or "at a set time", and a button that names the action and the count. The panel also has "Send a test to me" (D-083) and a line that says whether the sender domain is verified in Resend (D-085). A sent issue in the list shows its link clicks, with scanner clicks named apart (D-091). The panel also asks for a topic: none (a link to add one), one (shown), or several (a list to choose from) (D-090). Built so far (D-161): the drawer itself. Publish and Schedule open it. It asks where the post goes (site only, or site and email), who gets the email (topic, subject line, preview text) and when, shows a checks list, and ends in one button that names the action and the readers. The agent-text warning (D-128) is in the drawer, as advice. Not built: email only, and an email at the moment a scheduled post goes live (the API queues an email only for a live post).

*Picture in the Claude Doc: Publish drawer, light theme*

*Picture in the Claude Doc: Publish drawer, dark theme*

### 9. Email preview

This screen shows the post as readers will get it in their inbox. On the left are the subject line, preview text, from name and reply address, each with a short note such as "38 characters. Fits on most phones." The writer can send a test to any address and see when the last test arrived.

On the right, the email preview switches between desktop and phone, and between light and dark mail apps. The preview is always on a light frame, because that is how the email will look in most inboxes, even when the app is in dark theme.

Ideas from: the preview and test steps in Kit and beehiiv.

Built so far (D-164): the screen at `/posts/{id}/email`, opened from the editor. Subject line and preview text with length notes, the sender (from email settings), "Send a test to me", a desktop and phone frame, and a light and dark mail app view (the dark one is a guess). Not built: reply-to address, when the last test arrived.

*Picture in the Claude Doc: Email preview, light theme*

*Picture in the Claude Doc: Email preview, dark theme*

### 10. Newsletter

This is the list of every issue: the next one waiting for approval, the scheduled one, and past issues with readers, opens and clicks. Tabs lead to topics, the welcome email and the sign-up form. The right side shows the topics readers can pick, a check that email sending works, and the usual send day.

Opens count people, not Apple Mail's automatic opens, and a note under the table says so. New issues default to the writer's usual day and time, so most writers never have to pick a date.

Ideas from: Kit's broadcasts list.

Built so far (D-081, D-084): the table with post, status, when and readers, a failed issue's sentence, a line of delivery numbers (delivered, bounced, marked as spam) under the readers of a sent issue (D-086), Cancel send on a send that waits for its time, Try again or Send again on a failed or cancelled one, and the empty state. Built (D-167): each sent row has "View report", and the row shows its link clicks (the API did not send them before). Not built: tabs, the right side, opens, and the usual send day.

*Picture in the Claude Doc: Newsletter, light theme*

*Picture in the Claude Doc: Newsletter, dark theme*

### 11. Post report

One page for how a single post did, on the site and by email. Four numbers lead: delivered, human opens, verified clicks and finished reads. Under them are a chart of reads over the first 7 days, a bar list of how far people read, the links people clicked, and where web readers came from.

"How far people read" is the part we care about most. It shows the share of readers who reached each section of the post, so a writer can see where people stop. This builds on the attention idea in the analytics plan.

Ideas from: Ghost 6's post analytics, which puts email and web results on one page.

Built so far (D-167): the email half, at `/newsletter/{id}`. Sent to, delivered, bounced, marked as spam and verified clicks, with the links people clicked and their share. A "Not counted yet" section names human opens, finished reads, how far people read and where web readers came from, which need analytics. Not built: the chart of reads, and a report for a post that was never emailed.

*Picture in the Claude Doc: Post report, light theme*

*Picture in the Claude Doc: Post report, dark theme*

### 12. Subscribers

The full list of readers in a table: name, status, topics, joined date, where they came from, and how often they read to the end. Tabs filter by confirmed, waiting to confirm, bounced and unsubscribed. When the writer ticks rows, a bar appears with actions: add topic, export or remove.

We kept the columns to the ones that help a writer decide something. "Reads to the end" is there because it says more about a reader than opens do.

Built so far (D-092): a small line under the address, "Agreed to reading insights", for readers who ticked the box on the confirm page. Built (D-094): for the owner only, a "Download list (CSV)" button and an Erase action on each row that asks first. Not built: topics, how often they read to the end, ticking rows, erasing many at once. Built (D-166): an address opens the reader profile, and a "List health" button opens screen 15.

Ideas from: Buttondown's subscriber list, which shows source and engagement next to each person.

*Picture in the Claude Doc: Subscribers, light theme*

*Picture in the Claude Doc: Subscribers, dark theme*

### 13. Reader profile

Clicking a reader opens a drawer with their story. At the top are their email, status, topics, city and how they joined. Two numbers show emails opened and posts read to the end. Below is a timeline from newest to oldest: what they read, which links they clicked, replies they sent, and the day they joined.

This is the per-reader timeline from the analytics plan. It helps a writer see real people, not only totals. Replies are saved as notes that only the writer can see.

Ideas from: Buttondown's subscriber page and the per-person activity feeds in many email tools.

Built so far (D-166): the drawer, opened from an address on the Subscribers page. It shows the email, status, where they came from, when they asked and confirmed, whether they agreed to reading insights, and a timeline (asked, reminder, confirmed, each reading insights answer). Emails opened and posts read to the end are not counted yet, and the drawer says so. Not built: topics, city, clicks and reads in the timeline, reply notes.

*Picture in the Claude Doc: Reader profile, light theme*

*Picture in the Claude Doc: Reader profile, dark theme*

### 14. Analytics

The overview for the whole publication. A line under the title says the numbers are counted on the writer's own domain, with no cookies and no outside trackers. Tabs lead to website, email and list health, and a range control picks 7, 30 or 90 days or a year.

Four numbers lead: visitors, minutes spent reading, new subscribers and unsubscribes. The chart puts visitors and minutes read on one line chart, with a note that the spikes are newsletter days. Under it are traffic sources and the top posts, with the share read to the end.

Ideas from: Ghost's analytics tabs and date range.

Built so far (D-171): the website half. A range control (7, 30 or 90 days), four tiles (visitors, page views, minutes read, read to the end), a bar chart of visitors for each day with a text alternative, top pages with the share read to the end, where readers came from, countries and devices. A note says a visitor is counted once a day, and robots are left out. With no visits it says so and how to see the first one. Not built: the tabs for email and list health, the subscriber tiles, minutes on the chart, and a year range.

*Picture in the Claude Doc: Analytics, light theme*

*Picture in the Claude Doc: Analytics, dark theme*

### 15. List health

A plain report on whether email is landing in inboxes. A green banner says "Your list is in good shape" when it is. Four cards show bounce rate, spam reports, people who never confirmed, and quiet readers, each with the limit to stay under.

Below, AltPress lists the problems it already handled, such as addresses that stopped working. For readers who have been quiet for 90 days it offers three choices: send them a short "still want this?" email, pause them, or leave them. Nothing goes out until the writer sends it.

We made this its own screen because good delivery is what keeps a free newsletter working, and most tools hide it.

Ideas from: the bulk sender limits that Gmail and Yahoo ask senders to stay under, turned into plain words.

Built so far (D-166): the page at `/subscribers/health`, with the banner, the bounce rate and spam report cards (with their limits, 2% and 0.3%), people who never confirmed, and the problems already handled. Quiet readers show "Not counted yet" and the three choices are not built, because they need reading data.

*Picture in the Claude Doc: List health, light theme*

*Picture in the Claude Doc: List health, dark theme*

### 16. Agents

All agents on one page. A clear note at the top says agents never publish, send or delete on their own. Each agent has a card with what it does, its last run, and what it has spent this month. The agents that come later are shown in a quieter row, so writers know what is planned.

There is one "Pause all agents" button in the top bar. A writer should be able to stop every agent at once, without looking for it.

Ideas from: the Microsoft guidelines for human and AI interaction, which ask for clear limits and a global way to turn the system off.

Built so far (D-112): the page at `/agents`. It has the note that agents never publish, send or delete, a card for each of the two first agents (Research and Newsletter writing) with what it does, a state with an icon and a word (On, Close to the budget, Budget used up, Paused), this month's spend against its budget with a progress bar, a box for the monthly budget in dollars, and a pause button. "Pause all agents" is in the page header, not in the top bar. When it is on, a line says all agents are paused, the button becomes "Turn all agents back on" and each agent's own switch is locked. A quiet row lists the planned agents. The Newsletter writing card says "Coming soon", because that agent is not built yet. The Research card has an "Open Research" link (D-114). Built so far (D-114): the page at `/agents/research`. A card for the Exa key (the owner saves, replaces or removes it, and sees only its last 4 characters; an editor does not see this card), a box to ask a question with one indigo button, "Run research", and the pack: summary, key facts with numbered links to their sources, "Could not confirm" claims with a warning icon, and the sources with their site and date. Under it, a list of earlier packs, a page at a time. The pack has a teal bar and the words "Research pack by the Research agent". Built so far (D-115): a Research button in the editor (screen 7) opens a drawer with the earlier packs. Opening a pack shows "Add facts to the post", which puts the confirmed facts and their sources into the text as plain blocks, after the paragraph where the cursor is (or at the end if the writer has not clicked in the text, D-124). The drawer is a drawer like the post settings, not a tab, and the teal bar on agent text is not built. Built so far (D-116): "Delete this pack" under the open pack. It asks once ("Delete this pack? It goes to the trash for 30 days."), then moves the pack to the trash. Built so far (D-122): under "Earlier packs", a list "Recently deleted" with the question, the day it was deleted, the day it goes for good, and a "Restore" button for each pack. Not built: a deep or quick choice, and saved page copies. Built so far (D-118): the page at `/agents/newsletter`. A search box and a list of posts to pick from (at most 5, each with its status and date), a note box, one indigo button, "Write the letter", and the letter: a teal bar and the words "Letter by the Newsletter writing agent", a quiet button to open the draft in the editor, the 5 subject lines and 3 preview texts with a Copy button each, and a list of earlier letters. The Newsletter writing card on `/agents` now has an "Open Newsletter writing" link and no "Coming soon". Built so far (D-119): each subject line and preview text has a "Use in the email" button that saves it in the draft post. Built so far (D-120): a list "A research pack (optional)" in the Write a letter card, and a line on the letter when a pack was used. Built so far (D-121): "Delete this letter" under an open letter. It asks once, then moves the draft post to the trash for 30 days. The letter waits hidden with it: restoring the post from the trash brings the letter back (D-123). Built so far (D-127): the line over the text has a quiet button, "Accept agent text", that takes every teal bar off at once. Built so far (D-126): text that an agent wrote (research facts a person added, and the Newsletter agent's letter) has a teal bar in the left margin in the editor, and "Agent draft" on hover. A line with the agent icon and the word "Agent" shows over the text while it holds agent text. A bar goes when the writer edits that paragraph. Readers never see it. Built so far (D-125): under "Earlier letters", a list "Recently deleted letters" with the title, the day it was deleted, the day it goes for good, and a "Restore" button for each letter. Not built: more than one pack. The post settings drawer has a new "Email" section (D-119) with a subject line box and a preview text box. Not built on the Agents page: "last run" on a card (there are no runs yet), the "Pause all agents" button in the top bar, and the agent settings screen (17). Built so far (D-138): the letter also has a "Check the pictures" button under the link check. It lists each picture with an icon and a word, problems first, and shows the size and pixels. It is advice only and keeps nothing. Built so far (D-137): the letter has a "Check the links" button under the test button. It lists each link with an icon and a word, problems first. It is advice only and keeps nothing. Built so far (D-136): the letter has a "Send a test to me" button under "Open the draft in the editor". It emails the draft to the signed-in person only, with the subject and preview they chose. Built so far (D-129): the lists of deleted research packs and deleted letters have an "Empty the trash" button. It asks first, in red, then deletes everything in that list for good, up to 100 at a time.

*Picture in the Claude Doc: Agents, light theme*

*Picture in the Claude Doc: Agents, dark theme*

### 17. Agent settings

Settings for one agent, shown here for the Research agent. Each switch is one permission, with a short reason under it. Permissions that are never possible, such as publishing or sending, are shown greyed out with "Not possible for any agent", so the writer can see the limit, not just guess it.

Below are the monthly budget with a progress bar and the beats the agent watches each morning. The budget pauses the agent at 100%, and the writer gets a warning at 80%.

Ideas from: the same Microsoft guidelines, which ask to make clear what the system can and cannot do.

*Picture in the Claude Doc: Agent settings, light theme*

*Picture in the Claude Doc: Agent settings, dark theme*

### 18. Approvals

The inbox for everything agents made. The list on the left shows each item, who made it and when. The right side shows the chosen item in full: what will happen if the writer approves ("It is scheduled for Tue 23 Dec at 7:00 AM to all 4,210 subscribers"), and the content itself with the teal agent bar.

Three buttons sit at the bottom in a fixed order: Approve, Edit first and Reject. Keys work too: J and K to move, A, E and R to act. A writer with five items can clear them in under a minute.

Ideas from: Linear's triage inbox and its keyboard keys, and the Microsoft guidelines on letting people correct or dismiss what the system did.

*Picture in the Claude Doc: Approvals, light theme*

*Picture in the Claude Doc: Approvals, dark theme*

### 19. Activity log

Every action by people, agents and outside tools, newest first: who did it, what happened and the result. A blocked action, such as a tool trying to delete a subscriber without permission, shows as "Blocked" in red. Agent costs show next to their actions.

The log keeps a year of history and can be exported. When something odd happens, a writer should be able to find out why in one place.

Ideas from: the audit logs in team tools, and the Microsoft guideline that says to make clear why the system did what it did.

*Picture in the Claude Doc: Activity log, light theme*

*Picture in the Claude Doc: Activity log, dark theme*

### 20. Import

A four-step import from Substack or WordPress: upload the export, check posts, match subscribers, and review. The picture shows step 3, where each column in the subscriber file is matched to a field, with an example value from the file. The Import helper agent has checked the file and points out duplicates and broken addresses.

On the right, a summary shows what is coming over. A note says the old Substack stays as it is until the writer switches their domain. Moving should never feel like a one-way door.

Built so far (D-097): a "Import from Substack" card on the Import and export page. Pick the zip, see how many posts are in it and which are left out, and import them as drafts with a progress bar. The zip is opened on the writer's computer, and the posts go one at a time. Not built: the four steps, subscribers, the Import helper agent.

Built so far (D-107): under the "Send confirmation to N people" button there is a quieter one, "Send one reminder to N people". It shows only when some people got the email, did not click, and their link has ended. A line above it says who they are and that they get one reminder, no more. While a reminder goes out the card says "Sending the reminder in the background". "Last run" says if it was the first email or the reminder.

Built so far (D-105): the "Send confirmation emails" button now starts a background run and the page can be closed. While it runs the card says "Sending in the background" with how many are still waiting and how many have an email and a link, and the page asks for news every 4 seconds. After the run, a line says how it ended ("Last run: ...") and shows the problem if there was one.

Built so far (D-104): the confirm email has the postal address and a "Stop these emails" link at the bottom. The link opens a small page with one button. Until a postal address is saved, the card's button shows the message "Add your postal address in Settings, Email sending, first."

Built so far (D-103): a "Send confirmation emails" card after the import cards. It says how many imported people are waiting and has one button, "Send confirmation to 1,204 people". It sends 10 at a time with a progress bar and a "Stop after this part" button. It stops at the first problem and says what to do. Nobody gets two emails.

Built so far (D-102): an "Import subscribers from a CSV file" card under the Substack subscribers card. Pick a CSV file with a column named email (and a join day if it has one), see how many people are in it and how many rows are skipped, then add them as "waiting to confirm". Nobody is emailed. In the subscribers list they show as "Imported from a CSV file".

Built so far (D-101): an "Import Substack subscribers" card under the Substack posts card. Pick the same zip, see how many people are in the email list and how many rows are skipped, then add them as "waiting to confirm". Nobody is emailed. The zip is opened on the writer's computer, and the people go in parts of 100 with a progress bar. In the subscribers list they show on the Waiting tab as "Imported from Substack".

Built so far (D-106): pages come in too. The card says "Found 12 posts and 3 pages", the button says "Import 12 posts and 3 pages as drafts", and a page in the Posts list has the word "Page" after its title. Built so far (D-099): an "Import from WordPress" card under the Substack one. Pick the `.xml` export file, see how many posts and pages are in it, which site they are from, and what is left out (trash, other content). Pictures are copied only from that site. Each post comes in as a draft with its tags and category, and its old address is kept as a redirect. The file is read in the browser, one post at a time.

Ideas from: Substack's own export file, and the column matching found in most list imports.

*Picture in the Claude Doc: Import, step 3, light theme*

*Picture in the Claude Doc: Import, step 3, dark theme*

### 21. Export

One button makes a zip of everything: posts as Markdown and HTML, images, subscribers, analytics and settings. Built so far (D-095): posts and pages as Markdown and JSON, pictures, subscribers and topics, on the Import and export page, for the owner only. Built (D-096): a "Nightly backup" card with the state, the plan and the last 14 backups, each with a Download link. Not built: HTML, analytics, settings, the list of past exports. Each part says its format and size. Past exports are listed with download links. A second card shows that nightly backups are on.

This screen is the promise "your words and your list are yours" made real. The zip opens without an account and the files sit in the writer's own Cloudflare storage.

Ideas from: the full export in the MVP plan. Few tools give one complete zip, so this is a place where AltPress can stand out.

*Picture in the Claude Doc: Export, light theme*

*Picture in the Claude Doc: Export, dark theme*

### 22. Email sending

Settings for the Resend account: the API key (shown masked, with a note that it is stored encrypted), the audience, the from name and from address, and the postal address (a box of up to 5 lines, "Not set yet." in red until saved; it is printed in every email, and emailing readers waits for it, D-088). A table lists the domain records with a status for each. Three switches set the rules for every email: double opt-in, one-click unsubscribe and stopping after a hard bounce.

Each record has a one-line reason, such as "DKIM: signs each email", so a writer who is not technical still knows why it matters.

Ideas from: Resend's own domain page, with plainer words.

*Picture in the Claude Doc: Email sending, light theme*

*Picture in the Claude Doc: Email sending, dark theme*

### 23. Agent keys

This is the "agent door" from the MVP plan. At the top is the MCP server address to paste into Claude or another AI tool. Below is a table of keys, what each may do, and when it was last used. A box at the bottom lists all scopes, with publish, send and delete marked as always needing approval.

Keys show only their last characters. The rule that no key can publish, send or delete is written on the page, not hidden in docs.

Ideas from: the MCP and agent key plan in the tech stack doc.

*Picture in the Claude Doc: Agent keys, light theme*

*Picture in the Claude Doc: Agent keys, dark theme*

### 24. Site design

Theme, accent colour, heading font, tagline and what shows on the home page, with a live preview of the public site on the right. The preview switches between desktop and phone. Like the email preview, it always stays in light theme.

There are two themes: Margin (the default) and Concrete (D-150). Each has a small picture on its choice card. The preview draws the chosen theme. The Paper, Column and Ledger drafts are not built. When Concrete is chosen, a note says it ignores the accent colour and the headings choice. The sign-up box is part of the preview, so the writer sees how readers will join.

Ideas from: Ghost's design settings, which show changes next to the controls.

*Picture in the Claude Doc: Site design, light theme*

*Picture in the Claude Doc: Site design, dark theme*

### 25. Phone

Two phone screens side by side. The first is a short Home with the key numbers and the "Needs you" list. The second is an approval card with the same three choices as on the desktop, but with Approve on the right, where the thumb rests. A bottom bar leads to Home, Posts, Approvals and Readers.

On a phone, the writer mostly checks and approves. Writing long posts stays on the desktop. So the phone app is small and does those two jobs well.

Built so far (D-169): below 1024 px the side menu is gone and a bar at the bottom has Home, Posts, Approvals (with the count), Readers and More. "More" opens a sheet with the whole menu (Newsletter, Media, Agents, Settings and the rest). Escape, the close button and a tap outside close it. The top bar keeps the page name and "New post"; the search box and the bell are hidden. Pages use 16 px at the sides. On Approvals the list stacks above the card, the key hints are hidden and Approve stays on the right (it is still first for the keyboard). Settings sections wrap above the form. The Activity log drops its "Result" column, the Posts filters wrap, and the tables on Subscribers, Newsletter, Posts and Trash, and the tab strip on Subscribers, scroll inside their own box. Not built: a phone-sized Home (it is the desktop Home in one column), swipe to approve, and a short form of the editor. Writing long posts stays best on a tablet or desktop.

Ideas from: Linear's triage, made the size of a thumb.

*Picture in the Claude Doc: Phone screens, light theme*

*Picture in the Claude Doc: Phone screens, dark theme*

### 26. Media (proposed, added in code on 18 Dec 2026, no picture yet)

This screen is not in the Claude Doc. It was built from the other screens' rules. It lists every picture that was uploaded, newest first, in a grid with the file name, the size in pixels and the file size. One indigo button, "Add pictures", sits top right. "Show more" loads the next 24. It has loading, empty and error states. The cover picture box in the post's Settings drawer has a "Your pictures" button that opens the same grid, so a writer can reuse a picture.

Not built: delete, a copy-link button, search, and alt text.

### 27. Team (proposed, added in code on 18 Dec 2026, no picture yet)

This screen is not in the Claude Doc. It was built from the other screens' rules, and from the Agent keys screen. It is the "Team" part of Settings and only the Owner can open it. A table lists each person with their name, email address and role. The Owner has no controls. An Editor or an Author has a role box (Editor or Author) and a "Remove" button, which asks "Name can no longer sign in. Their posts stay." before it does anything. One indigo button, "Add person", opens a form with a name, an email address and a role. It says the person signs in with a link sent to that address, so email sending must be connected. It has loading and error states. There is no empty state, because the Owner is always listed.

Not built: an invite email from AltPress, a second Owner, the Author-may-publish setting, a list of people who were removed, and a way to turn a removed person back on without adding them again.

### 28. Tags and categories (proposed, added in code on 19 Dec 2026, no picture yet)

This screen is not in the Claude Doc. It was built from the other screens' rules, and from the Team screen. It is a part of Settings, between Team and Agent keys and API. The Settings menu in the Claude Doc has no such item, so Mridu should say if the screen belongs somewhere else. Two cards, Categories and Tags, list each label with its public address (`/tag/home-loans`) and how many posts use it. An Owner or an Editor sees "Rename" and "Delete" on each row. "Rename" opens a box with "Save name" (the one indigo button in that row) and says where the page moves to ("The old address sends readers to the new one."). A name whose address another label has shows the server's answer. "Delete" asks first ("It comes off 3 posts. The posts stay. Its page at /tag/mortgages stops working.") and then deletes at once, with no approval step (D-052). An Author sees the list only and a short note. It has loading, empty and error states, with a "Try again" button.

Not built: making a new tag or category here (they are made in a post's Settings drawer), merging two labels, sorting, and search.

### 29. Site code (proposed, added in code on 31 Dec 2026, no picture yet)

This screen is not in the Claude Doc (D-142). It is a part of Settings, after Site design, and only the Owner can open it. A note at the top says that Google tools set cookies and see reader IP addresses, that readers in the EU and India may need to agree first, and that AltPress has no consent banner yet.

Two small fields, "Google Analytics ID" (like G-ABC123XYZ) and "Google Tag Manager ID" (like GTM-ABC123), then three code boxes: Header, Body start and Body end. Each says where the code goes. Under them a list says which pages get the code (home, posts, tags, categories, search) and which never do (admin, sign-in, emails, feeds). When a code box has text, a red note says the page rules are widened, and a tick box "I understand this code runs on every page my readers see" must be ticked to save. One indigo button, "Save site code". Loading, error and saved states as on the other settings screens.

Not built: a preview, a test of the ID, and a consent banner.

### 30. Publication (proposed, added in code on 2 Jan 2027, no picture yet)

This screen is not in the Claude Doc (D-168). It is the "Publication" item of Settings, which the Settings menu already listed. Only the Owner can open it. It has two parts. "Name" is one field and a "Save name" button; the name shows in the header of the public site and in emails. "Menu" sets which pages sit in the header of the public site after Home and Search. Each link has a name field, "Move up", "Move down" and "Remove" buttons. A list of published pages and an "Add to menu" button add a link. "Save menu" is the one indigo button. The menu holds up to 6 links, and a link name is 1 to 30 characters. If a page in the menu is not published now, a note says readers do not see its link. "Start a page" makes a draft page and opens it in the editor, so a new writer can make About and Contact pages. The Posts list also has a "New page" button.

Not built: links to other websites in the menu, a footer menu, a logo, and a preview of the header.

*Picture in the Claude Doc: none*

Screens 26 to 30, and every other dashboard screen, follow `docs/UI_RULES.md`. `packages/dashboard/src/look.test.ts` checks it.

## Open questions for Mridu

These are choices I made to finish the drawings. Each one is easy to change before the build starts.

1. **Phone app in the MVP, or later?** The phone screens only check and approve. They could be a small web app at first, which saves time.
2. **Approvals as its own item in the side menu?** Right now it sits under Agents, with a count, and is also reachable from Home. If agents become a big part of daily use, it may deserve its own place at the top.
3. **Tuesday 7:00 AM as the default send time?** It is only a starting value in the drawings. Each writer can change it in the setup wizard.
4. **Attention Score in the MVP, or in phase 2?** The screens show minutes read and "read to the end", which are simple to count. The full score from the analytics plan could come later.
5. **Same indigo in the marketing site and the app?** This is still open from the design system docs. The screens use the app's indigo.
6. **Theme names Paper, Column and Ledger?** These are working names for the three starting site themes.

## Sources

Pages read on 15 December 2026. Product screens and help pages change often, so check them again before the build.

- [Buttondown changelog, 20 August 2025](https://buttondown.com/changelog/2025-08-20): the new home page of to-dos.
- [Buttondown subscriber dashboard](https://docs.buttondown.com/subscriber-dashboard): columns in the subscriber list.
- [Substack dashboard post](https://on.substack.com/p/dashboard): what the home page shows.
- [Ghost dashboard help](https://ghost.org/help/dashboard/): analytics tabs and the date range.
- [beehiiv review page help](https://www.beehiiv.com/support/article/31813557023255-options-on-the-review-page-of-the-post-flow): the checks before a send.
- [Kit broadcasts help](https://help.kit.com/en/articles/2934648-creating-sending-and-publishing-broadcasts): one page to send, publish or both.
- [Linear triage](https://linear.app/docs/triage?noRedirect=1) and [Linear inbox](https://linear.app/docs/inbox.md): keyboard keys for fast decisions.
- [Microsoft guidelines for human-AI interaction](https://www.microsoft.com/en-us/research/blog/guidelines-for-human-ai-interaction-design): limits, corrections and global controls for agents.

The screens also build on our own docs: the [web app design system](../DESIGN.md), the [MVP plan](PRD.md), the [AI agents doc](AI_AGENTS.md), the [tech stack doc](ARCHITECTURE.md) and the [analytics plan](ANALYTICS.md).

