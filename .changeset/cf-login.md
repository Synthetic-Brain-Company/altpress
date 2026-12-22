---
"create-altpress": patch
---

The setup command now checks properly that you are signed in to Cloudflare, and signs you in with `cf auth login` if you are not.
