# create-altpress

## 0.2.7

### Patch Changes

- 611a645: The dashboard looks tidier. The editor keeps its buttons in two clear rows, lists show loading bars instead of plain text, "Import posts" on the empty Posts page opens Import and export, and the open tab in the phone settings menu is always in view.
- 9534134: Emails to readers and to you now have a clean, styled design: the sign-up confirm email, the reminder, the "manage your choices" email and the sign-in email. The look is the same on every site. Plain-text mail is unchanged.
- c9b85b4: The "Manage subscription" page now tells new readers where to sign up. It is only for people already on your list, so it says "Not on the list yet?" and links to the sign-up box on the home page.

## 0.2.6

### Patch Changes

- 2dd13fc: The admin panel now has one shared set of colours, sizes and shadows for light and dark. Warning and success colours exist in both themes, and drawers and menus have proper shadows and backdrops.
- a08c9c1: The agent and data screens (Agents, Research, Newsletter writing, the activity log, Approvals, and Import and export) now share the look of the rest of the dashboard. The side menu icons are larger, and the top bar shows each step of a page as a link back to its screen.
- 86de21f: The post editor, the email preview and every side panel in the admin now look and behave the same. Panels are 384 px wide and keep the Tab key inside. Nothing about saving, publishing or sending changed.
- 5075e0f: The admin panel no longer scrolls the whole window. The side menu and the top bar stay in place and only the page scrolls. The Agents, Research and Newsletter writing pages now have space at the sides, and the editor's side panel fits the page.
- be0cd0a: The list screens (Home, Posts, Newsletter, Subscribers, List health, email reports, Trash and Media) now share one look: the same title, tabs, tables, empty states and buttons. Erasing a reader now asks in a small box in the middle of the screen.
- 1af6883: The sign-in screen, the setup steps and Analytics now look and behave like the rest of the admin panel. A new test keeps every admin screen on the same shared parts.
- 2fc1e79: The update command is easier to read. It shows each version with a short list of what changed, with no author names or links, and it shows the address of the full notes at the end.
- ac7ff77: Settings now has one layout: the title across the top, the menu on the left (a row of links on a phone), and a heading and cards in every section. Sections that are not built yet are no longer listed.
- 6435624: The Analytics screen now shows how many people visit your site. It counts visitors, page views and reading time, and shows your top pages, where readers came from, their countries and their devices. It sets no cookies, keeps no IP address and leaves robots out.
- 88440b7: The admin panel now has one set of shared building blocks (buttons, fields, cards, tabs, tables, alerts and panels). Only the Help screen uses them so far. The other screens move over in the next releases.

## 0.2.5

### Patch Changes

- 26d1fcb: The post editor can add task lists, tables and callout boxes from the "/" menu. They show on the site, in email and in the Markdown copy of a post.
- cec4358: The post editor has a Link button (and Ctrl K), and buttons for underline, strikethrough, code, divider, clear formatting, undo and redo.
- 389a270: The post editor has a small menu over selected words, and a "/" menu for adding headings, lists, quotes, code blocks, dividers and pictures.
- 77027b5: The post editor now has one side panel with three tabs: Post, Research and SEO. It sits beside your text, so you can keep writing while it is open. The Post tab shows a word count and reading time.
- 01914c4: There is a new email preview screen. It shows a post as readers will get it in their inbox, on desktop and phone, with a way to send yourself a test. Open it from the "Email preview" button in the editor.
- 67fa4b1: Home now shows your subscribers, how the last email was delivered, and a "Last send" card with bounces, spam reports and link clicks.
- 8110048: Each email you send now has a report page with delivery numbers, verified clicks and a table of the links people clicked. Open it from "View report" on the Newsletter page or the Home card. Link clicks now also show on the Newsletter page and on Home, where they were missing.
- 4066601: The posts list opens the editor: the title is a link, each row has an Edit button, and a live post has a View button.
- 84fb719: The dashboard now fits a phone. The side menu becomes a bar at the bottom with Home, Posts, Approvals, Readers and More, and "More" opens the full menu. Pages use the whole width, and approving a request works with one thumb.
- 4124c65: The posts list is cleaner: each row has one small menu instead of four buttons, and tags show as small pills.
- 55c7fc7: Publish and Schedule now open a drawer. A writer can choose site only or site and email, pick the topic, edit the subject line, see a list of checks, and publish and email in one step.
- c50a8c7: You can now make About and Contact pages ("New page" on the Posts list, or "Start a page" in Settings), choose up to 6 published pages for the menu at the top of your site, and change the name of your publication. Find these in Settings, under Publication.
- 867ee84: You can now click a reader on the Subscribers page to see their profile and timeline. There is also a new List health page that shows your bounce rate and spam reports against the limits Gmail and Yahoo ask for.

## 0.2.4

### Patch Changes

- 0c86ce5: The address of a draft now follows its title until you type your own address or the post goes live. The Address field is the first field in the post settings. The cover picture buttons no longer break into two lines in a narrow panel. No update step is needed.
- 0fa0114: The setup command now shows each step with a spinner and a check mark (or a cross if it failed), in colour, and ends with a clear last screen. Creating the database, the KV namespace and the file bucket are separate steps. Output that goes to a file or to CI stays plain text. No update step is needed.

## 0.2.3

### Patch Changes

- 91e6272: When a first deploy fails, the setup command now shows the full reason from Cloudflare (it used to cut it off). If the deploy made the Worker before it failed, the command now removes the Worker too, so you can run it again with the same name. No update step is needed.

## 0.2.2

### Patch Changes

- 08c58a9: The setup package is now called @altpress/altpress. To set up a site, run `npx @altpress/altpress@latest`. To update a site, run `npx @altpress/altpress@latest update` inside the site folder. No update step is needed for sites that already run.

## 0.2.1

### Patch Changes

- 9c4185b: The setup command can now be published to npm, so `npm create altpress@latest` works once a release is published. It no longer needs any other AltPress package. No update step is needed.

## 0.2.0

### Minor Changes

- 07a1a1c: The first version of AltPress for real use: a blog and a newsletter on your own Cloudflare account, with import from Substack and WordPress and a full export of your posts and subscribers. Since the last release this adds a sign-in email limit (3 a minute for each address), helper agents that start switched off until you turn them on, and the option `--from <folder>` for the setup and update commands, which installs from a local copy of the code. Google Tag Manager and your own code boxes on Settings > Site code are switched off for now, because a script on a public page could act as you. The Google Analytics ID still works. Run the update command to get the new sign-in limit in your config. No other step is needed.
- 42de2de: A new site now starts with 4 sample posts and 1 sample page, so the first visit is not empty. A banner on Home and Posts has one button that removes them, and nothing else. The samples are never emailed and are left out of the sitemap, the RSS feed and llms.txt. Existing sites do not get samples when they update. This update adds a small database change that runs by itself.
- dc8f68c: Your public site has a second look, called Concrete: big heavy headlines, hard black borders, black and yellow. Open Settings, then Site design, and choose between Margin (the calm default) and Concrete. Readers see the change within seconds. Only the owner can change it. No update step is needed.

### Patch Changes

- a586ece: In the editor, the line about the teal bar now has an "Accept agent text" button. It takes the teal bar off all the agent text in the post at once, when you have read it and want it as your own. No update step is needed.
- c46dc4f: Adds the base for the helper agents: a run log, a monthly spending cap and a pause switch for each agent, a kill switch for all of them, and the Workers AI binding in your Worker config. No agent is switched on yet. You can see and change the caps at `/api/v1/agents` (a screen for them comes later). If you update an existing site, the setup command adds the `AI` binding to your config for you.
- 71fd32c: When you press Publish or Schedule on a post that still has words an agent wrote, the warning now says how many parts of the post are left, for example "3 parts of this post still have words an agent wrote". No update step is needed.
- 5ac5245: The warning before you publish a post with words an agent wrote now says which part you are on, for example "Part 2 of 3", between the Previous and Next buttons. No update step is needed.
- 05daaba: In the editor, text that an agent wrote now has a teal bar in the left margin, so you can tell your words from the agent's. The bar goes when you edit those words. Readers never see it. This covers research facts you add to a post and letters from the Newsletter writing agent. No update step is needed.
- b7ee6b9: The Agents page in the dashboard now shows each helper agent's spend this month against its budget. You can change a budget, pause one agent, or pause all agents with one button. No agent is switched on yet.
- 532d38d: You can now turn on the Turnstile bot check for the sign-up form from Settings > Email sending.
- 115572e: You can now cancel an email that waits for its send time, and try a failed or cancelled email again, from the Newsletter page.
- e9c9360: The setup command now checks properly that you are signed in to Cloudflare, and signs you in with `cf auth login` if you are not.
- 3a0dc43: You can now send the confirmation email to people you imported. On the Import and export page, the new "Send confirmation emails" card shows how many people are waiting. Nobody is emailed until you press the button.
- 27fe09d: Readers now see an unticked box on the confirm page, asking if the site may see which emails they open and what they read. Their answer is saved. Nothing uses it yet.
- 63bb94f: You can now bring in subscribers from a CSV file. On the Import and export page, choose the file. The people are added as "waiting to confirm". Nobody is emailed until you decide to.
- 8da9580: You can now delete a letter on the Newsletter writing page. The letter and its subject lines are deleted, and its draft post goes to the trash for 30 days. A letter that was sent or is live cannot be deleted here.
- 30e994d: Each row in the trash lists (research packs, deleted letters and posts) now has a "Delete for good" button. It asks first, then removes that one item without waiting for the 30 days. Only a person can do it. No update step is needed.
- fadf2dd: You can now delete a research pack on the Research page. It asks once first, and the delete cannot be undone. Text you already added to a post stays.
- 00548f4: The Newsletter page now shows how many emails Resend delivered, bounced and had marked as spam for each sent issue.
- 4d8e765: The "Email to readers" panel now tells you if your sender address is not on a domain verified in Resend.
- 04e3b2f: A new post now opens ready to write in. Before, it opened as read-only with a note that the editor could not show it. Some text in the Site design preview is darker so it is easier to read. No update step is needed.
- 5bc72cc: Emails now send a smaller copy of very wide pictures (over 1200 pixels). The copy keeps the picture's type, so it also shows in email programs that cannot show WebP. Pictures that are already 1200 pixels wide or less are not changed, and neither is the reader site. No update step is needed.
- 4a42370: A post now has an email subject line and a preview text. Set them in the post settings, under Email, or use a line from the Newsletter writing agent. An empty subject uses the post title. This update adds two columns to the database. Run `altpress update` to apply it.
- 649ed79: The Trash page now has an "Empty the trash" button. It asks first, then deletes every post in the trash for good, without waiting for the 30 days. Only an Owner or Editor can do it. No update step is needed.
- 2062f03: The lists of deleted research packs and deleted letters now have an "Empty the trash" button. It asks first, then deletes everything in that list for good, without waiting for the 30 days. Only a person can do it. No update step is needed.
- 164f41c: The owner can now download the whole subscriber list as a CSV file and erase one reader. Erasing removes them from Resend and from AltPress, and keeps only a one-way mark of the address.
- d37a35a: The owner can now download the whole site as one zip: every post and page as Markdown and JSON, every picture, the subscriber list and the topics. It opens without AltPress or an account.
- fc4d0fd: In the editor, "Add facts to the post" now puts the research facts and their sources after the paragraph where your cursor is, not at the end of the text. If you have not clicked in the text yet, they still go at the end. No update step is needed.
- b2b4247: The first deploy now uploads the three secret keys with the site, so a new site can be deployed.
- e7a617f: The confirmation email for imported people now shows your postal address and a link to stop these emails. Sending it needs a postal address in Settings, Email sending.
- 41fd5c1: The confirmation emails now go out in the background. Press the button once and close the page: the site keeps sending until everyone waiting has the email. New sites get the extra background job in their config. For sites you already set up, the next update adds it.
- 4d70bd2: You can now send one reminder to imported people who did not click the confirmation link. It is a second button on the same card, with the count on it, and nothing is sent until you press it. Each person can get one reminder, and no more. The first button now counts only people who were never emailed. This update adds one column to the database; `altpress update` applies it.
- 514882c: You can now ask to email a live post to your confirmed readers. The ask is saved and waits to be sent. Nothing goes out yet. An agent key can only ask: you approve first.
- 4a20fe2: You can now email a live post from the editor. A new Email to readers button shows how many readers will get it, and the Newsletter page lists every issue with where it stands.
- 001a512: The letter from the Newsletter writing agent now has a "Check the pictures" button. It finds pictures that are very big or very wide, pictures with no alt text, and pictures whose file is gone, before you send. It is only advice and does not stop you from sending. No update step is needed.
- 6351fe1: The letter from the Newsletter writing agent now has a "Check the links" button. It finds links that are broken, for example a link to a post that is still a draft, before you send. It is only advice and does not stop you from sending. No update step is needed.
- 42a6188: The Newsletter writing page now has a "Recently deleted letters" list. It shows each deleted letter with the day it goes for good and a Restore button that brings back the letter and its draft post. No update step is needed.
- 7529b1f: The letter from the Newsletter writing agent now has a "Send a test to me" button. It emails the draft to your own address only, with the subject line and preview text you chose, so you can see it as readers will. No update step is needed.
- e35ec0b: When you delete a letter that the Newsletter writing agent wrote, the letter now waits in the trash with its draft post. If you restore the post from the trash within 30 days, the letter and its subject lines come back. No update step is needed.
- 4728197: Link clicks. Every link in a newsletter email now goes through your own site, so AltPress can count the clicks for each issue. Clicks that look like a mail scanner are counted apart. In Resend, turn off click tracking for your sending domain.
- c16a23d: Agents connected by an agent key can now ask how many subscribers you have, with the new `list_subscribers_count` tool. It needs the `subscribers:count` scope and gives numbers only, never an address or a name.
- 0ce9782: The Newsletter writing agent can now write a letter from 1 to 5 of your posts. It saves a draft post marked "Agent draft", with 5 subject lines and 3 preview texts to choose from. It never sends or publishes anything. There is no screen for it yet.
- 1897f0e: The Newsletter writing agent can now use a research pack. Pick one on the Newsletter writing page and the agent reads its confirmed facts and says where each one comes from. This update adds one column to the database. Run `altpress update` to apply it.
- fe798f5: There is now a Newsletter writing page in the dashboard. Pick up to 5 posts, add a note, and the agent writes a letter as a draft. Copy a subject line or preview text, or open the draft in the editor.
- f0bc30e: The warning before you publish a post with words an agent wrote now has "Previous" and "Next" buttons when there is more than one such part. They move through those parts one by one. No update step is needed.
- f08019d: AltPress now makes a backup of your database every night and keeps it in your own R2 storage. The newest 14 are kept. You can download them from the Import and export page.
- 2dbcb46: Old Substack links now keep working. After you publish an imported post, its old address (like /p/my-post) goes to the new post. Run the Substack import again to add this for posts you imported before.
- 99aaddb: Imported posts from Substack and WordPress now keep their original date. When you publish one, it shows the date it had on your old site instead of today. Run the same import again to add the date to posts you imported before. This needs a database update, which `altpress update` applies.
- 8680c19: Setup now makes the first owner with plain SQL, so it also works on the Windows command line.
- f94b6a3: Pages such as About and Contact are now in your sitemap, so search engines can find them.
- 0d70208: "Check the pictures" no longer warns about very wide pictures, because the email now sends a smaller copy of them. It still warns about big files and missing alt text. No update step is needed.
- 575e349: Email sending settings now ask for your postal address. It is printed at the bottom of every email to readers, and you cannot email readers until it is saved.
- c469e0b: In the editor, when you press Publish or Schedule on a post that still has words an agent wrote, a warning now reminds you to read them first. You can accept them right there. It never stops you from publishing. No update step is needed.
- 3b9f9dd: Readers can now change their reading-insights choice. Every email has an "Email choices" link. It leads to a page that mails the reader a sign-in link, then lets them say yes or no.
- cad2f09: The Research agent can now be used through the API. Save your Exa key, ask a question, and get back a short pack where every fact has a link. It only reads. It cannot publish, send or delete.
- e6e2669: The editor has a Research button. It opens your research packs, and one press adds a pack's confirmed facts and their sources to the post as plain text you can edit.
- bc11d34: There is now a Research page in the dashboard. Save your Exa key, ask a question and read the pack, where every fact has a link to its source. Earlier packs are listed below.
- 7a6feed: A research pack that you delete now stays in a trash for 30 days, and you can restore it from "Recently deleted" on the Research page. After 30 days it is deleted for good. If you update an existing site, run `altpress update`: it adds one column to the research packs table.
- 5752f81: A reader who confirms their sign-up now becomes a contact in your Resend segment. If Resend is not ready, the 5-minute clock tries again. This adds one column to the subscribers table.
- 037e725: AltPress now listens to Resend. A reader who unsubscribes, marks a mail as spam or has an address that bounces for good is taken off the list. You add the webhook in Resend and save its signing secret once.
- f6a1f90: An issue you queue now goes out: AltPress makes the broadcast in Resend and sends it once to your confirmed readers, at the time you chose. If it fails, the issue says why in plain words.
- 66fd3d6: An agent key can now ask to email a post with the new request_send tool. Nothing is sent until you approve it.
- 64a72b2: Setup now checks that the site name is free before it creates anything, and removes what it made when it fails before the first deploy, so you can run it again with the same name.
- 450f637: When a Cloudflare step fails, the setup and update commands now show what Cloudflare said.
- 3034afe: The warning before you publish a post that still has words an agent wrote now has a "Show the first one" button. It selects that part of the post and scrolls to it, so you can read it. No update step is needed.
- 09fb64b: The confirmation email that readers get after signing up now ends with a link to stop, your site name and your postal address. If you have not saved a postal address yet, sign-up still works and the address line is left out.
- f355c21: New page Settings > Site code (owner only). Add a Google Analytics ID, a Google Tag Manager ID, or your own code for the header and the body of your public pages. Nothing is added unless you fill it in. Your own code makes the security rules of the public pages wider, and the page says so. The setup wizard now says where to put your Exa key. No update step is needed.
- f6b59e9: Readers can now sign up for the newsletter with a form on your site and confirm their address by email (double opt-in). Sending issues comes in a later release.
- 774bfe2: The Subscribers page now shows your readers, with a tab for each status (confirmed, waiting to confirm, unsubscribed, bounced, marked as spam) and a count on each tab.
- f40d57a: You can now import your posts from Substack. On the Import and export page, pick the zip file from Substack. Every post comes in as a draft, with its pictures copied into your own storage. Nothing is published or sent.
- 3d08470: You can now bring in your Substack subscribers. On the Import and export page, choose the same zip you used for your posts. The people are added as "waiting to confirm". Nobody is emailed and nobody is sent to Resend until they confirm.
- 05854c1: You can send 10 test emails an hour. After that, "Send a test to me" says how long to wait.
- 8ff6f06: You can now send a test of a post to your own inbox before you email your readers. Press Send a test to me in the Email to readers panel.
- ccf698d: Your public site has a new look called Margin. It puts the writing first: one calm column, a serif font for the text, and a light or dark look that follows the reader's device. The sign-up and email choice pages look the same as the rest of the site. No update step is needed.
- d58f4ff: Topics. In Settings, Email sending, you can now add topics (kinds of email readers can choose to get). Every email goes to one topic, so add one before your next send.
- 1710896: The sign-up form can now use a Cloudflare Turnstile check, and each reader is limited to 5 sign-up tries a minute. New sites get the limit in their config, and `update` adds it to existing sites.
- 087b551: Settings > Email sending now has a card that shows the address and events to set up in Resend, and saves the webhook signing secret.
- 74e233f: The setup command now starts pnpm and other tools correctly on Windows.
- aaf5930: The setup command now unpacks the download on Windows, and its error messages show the real reason.
- 73f68f9: You can now import posts from WordPress. On the Import and export page, choose your WordPress export file. Every post comes in as a draft with its pictures, tags and category, and its old address goes to it once you publish it. Pages are not imported yet.
- 77fb7c7: The WordPress import now brings in your pages too, such as About and Contact. They come in as drafts, like posts, and keep their old address. Pick "All content" or "Pages" when you export from WordPress.

## 0.1.0

### Minor Changes

- 110e2db: First release of AltPress. Write and publish posts in a dashboard, a reader site with search, tags, categories and pictures, agent keys and an MCP server where agents draft and people decide, the setup command, and the update command.
