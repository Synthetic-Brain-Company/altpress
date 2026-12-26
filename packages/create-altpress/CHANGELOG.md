# create-altpress

## 0.1.1

### Patch Changes

- 532d38d: You can now turn on the Turnstile bot check for the sign-up form from Settings > Email sending.
- 115572e: You can now cancel an email that waits for its send time, and try a failed or cancelled email again, from the Newsletter page.
- e9c9360: The setup command now checks properly that you are signed in to Cloudflare, and signs you in with `cf auth login` if you are not.
- 3a0dc43: You can now send the confirmation email to people you imported. On the Import and export page, the new "Send confirmation emails" card shows how many people are waiting. Nobody is emailed until you press the button.
- 27fe09d: Readers now see an unticked box on the confirm page, asking if the site may see which emails they open and what they read. Their answer is saved. Nothing uses it yet.
- 63bb94f: You can now bring in subscribers from a CSV file. On the Import and export page, choose the file. The people are added as "waiting to confirm". Nobody is emailed until you decide to.
- 00548f4: The Newsletter page now shows how many emails Resend delivered, bounced and had marked as spam for each sent issue.
- 4d8e765: The "Email to readers" panel now tells you if your sender address is not on a domain verified in Resend.
- 164f41c: The owner can now download the whole subscriber list as a CSV file and erase one reader. Erasing removes them from Resend and from AltPress, and keeps only a one-way mark of the address.
- d37a35a: The owner can now download the whole site as one zip: every post and page as Markdown and JSON, every picture, the subscriber list and the topics. It opens without AltPress or an account.
- b2b4247: The first deploy now uploads the three secret keys with the site, so a new site can be deployed.
- e7a617f: The confirmation email for imported people now shows your postal address and a link to stop these emails. Sending it needs a postal address in Settings, Email sending.
- 514882c: You can now ask to email a live post to your confirmed readers. The ask is saved and waits to be sent. Nothing goes out yet. An agent key can only ask: you approve first.
- 4a20fe2: You can now email a live post from the editor. A new Email to readers button shows how many readers will get it, and the Newsletter page lists every issue with where it stands.
- 4728197: Link clicks. Every link in a newsletter email now goes through your own site, so AltPress can count the clicks for each issue. Clicks that look like a mail scanner are counted apart. In Resend, turn off click tracking for your sending domain.
- f08019d: AltPress now makes a backup of your database every night and keeps it in your own R2 storage. The newest 14 are kept. You can download them from the Import and export page.
- 2dbcb46: Old Substack links now keep working. After you publish an imported post, its old address (like /p/my-post) goes to the new post. Run the Substack import again to add this for posts you imported before.
- 99aaddb: Imported posts from Substack and WordPress now keep their original date. When you publish one, it shows the date it had on your old site instead of today. Run the same import again to add the date to posts you imported before. This needs a database update, which `altpress update` applies.
- 8680c19: Setup now makes the first owner with plain SQL, so it also works on the Windows command line.
- 575e349: Email sending settings now ask for your postal address. It is printed at the bottom of every email to readers, and you cannot email readers until it is saved.
- 3b9f9dd: Readers can now change their reading-insights choice. Every email has an "Email choices" link. It leads to a page that mails the reader a sign-in link, then lets them say yes or no.
- 5752f81: A reader who confirms their sign-up now becomes a contact in your Resend segment. If Resend is not ready, the 5-minute clock tries again. This adds one column to the subscribers table.
- 037e725: AltPress now listens to Resend. A reader who unsubscribes, marks a mail as spam or has an address that bounces for good is taken off the list. You add the webhook in Resend and save its signing secret once.
- f6a1f90: An issue you queue now goes out: AltPress makes the broadcast in Resend and sends it once to your confirmed readers, at the time you chose. If it fails, the issue says why in plain words.
- 66fd3d6: An agent key can now ask to email a post with the new request_send tool. Nothing is sent until you approve it.
- 64a72b2: Setup now checks that the site name is free before it creates anything, and removes what it made when it fails before the first deploy, so you can run it again with the same name.
- 450f637: When a Cloudflare step fails, the setup and update commands now show what Cloudflare said.
- f6b59e9: Readers can now sign up for the newsletter with a form on your site and confirm their address by email (double opt-in). Sending issues comes in a later release.
- 774bfe2: The Subscribers page now shows your readers, with a tab for each status (confirmed, waiting to confirm, unsubscribed, bounced, marked as spam) and a count on each tab.
- f40d57a: You can now import your posts from Substack. On the Import and export page, pick the zip file from Substack. Every post comes in as a draft, with its pictures copied into your own storage. Nothing is published or sent.
- 3d08470: You can now bring in your Substack subscribers. On the Import and export page, choose the same zip you used for your posts. The people are added as "waiting to confirm". Nobody is emailed and nobody is sent to Resend until they confirm.
- 05854c1: You can send 10 test emails an hour. After that, "Send a test to me" says how long to wait.
- 8ff6f06: You can now send a test of a post to your own inbox before you email your readers. Press Send a test to me in the Email to readers panel.
- d58f4ff: Topics. In Settings, Email sending, you can now add topics (kinds of email readers can choose to get). Every email goes to one topic, so add one before your next send.
- 1710896: The sign-up form can now use a Cloudflare Turnstile check, and each reader is limited to 5 sign-up tries a minute. New sites get the limit in their config, and `update` adds it to existing sites.
- 087b551: Settings > Email sending now has a card that shows the address and events to set up in Resend, and saves the webhook signing secret.
- 74e233f: The setup command now starts pnpm and other tools correctly on Windows.
- aaf5930: The setup command now unpacks the download on Windows, and its error messages show the real reason.
- 73f68f9: You can now import posts from WordPress. On the Import and export page, choose your WordPress export file. Every post comes in as a draft with its pictures, tags and category, and its old address goes to it once you publish it. Pages are not imported yet.

## 0.1.0

### Minor Changes

- 110e2db: First release of AltPress. Write and publish posts in a dashboard, a reader site with search, tags, categories and pictures, agent keys and an MCP server where agents draft and people decide, the setup command, and the update command.
