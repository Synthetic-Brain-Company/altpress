---
"create-altpress": patch
---

Setup now checks that the site name is free before it creates anything, and removes what it made when it fails before the first deploy, so you can run it again with the same name.
