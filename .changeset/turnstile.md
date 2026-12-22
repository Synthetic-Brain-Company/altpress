---
"create-altpress": patch
---

The sign-up form can now use a Cloudflare Turnstile check, and each reader is limited to 5 sign-up tries a minute. New sites get the limit in their config, and `update` adds it to existing sites.
