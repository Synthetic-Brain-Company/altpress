---
"create-altpress": patch
---

Adds the base for the helper agents: a run log, a monthly spending cap and a pause switch for each agent, a kill switch for all of them, and the Workers AI binding in your Worker config. No agent is switched on yet. You can see and change the caps at `/api/v1/agents` (a screen for them comes later). If you update an existing site, the setup command adds the `AI` binding to your config for you.
