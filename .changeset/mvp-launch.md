---
"create-altpress": minor
---

The first version of AltPress for real use: a blog and a newsletter on your own Cloudflare account, with import from Substack and WordPress and a full export of your posts and subscribers. Since the last release this adds a sign-in email limit (3 a minute for each address), helper agents that start switched off until you turn them on, and the option `--from <folder>` for the setup and update commands, which installs from a local copy of the code. Google Tag Manager and your own code boxes on Settings > Site code are switched off for now, because a script on a public page could act as you. The Google Analytics ID still works. Run the update command to get the new sign-in limit in your config. No other step is needed.
