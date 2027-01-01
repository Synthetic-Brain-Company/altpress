---
"@altpress/altpress": patch
---

When a first deploy fails, the setup command now shows the full reason from Cloudflare (it used to cut it off). If the deploy made the Worker before it failed, the command now removes the Worker too, so you can run it again with the same name. No update step is needed.
