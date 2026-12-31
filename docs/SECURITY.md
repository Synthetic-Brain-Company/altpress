# Security

How AltPress keeps owners, readers and their keys safe. Read this before you touch sign-in, keys, secrets, webhooks, the approval gate, the reader site script or anything that handles subscriber data. To report a security problem, see `SECURITY.md` in the root.

Most of this file comes from the tech stack and AI agents planning docs (`docs/ARCHITECTURE.md`, `docs/AI_AGENTS.md`) and is **(proposed)** until it is built. The rules in `CLAUDE.md` > Hard rules 2, 3, 4 and 6 are not proposals: build to them.

---

## What we protect

| Thing | Why it matters |
|---|---|
| Subscriber emails and consent records | The writer's list is their business. Leaking it hurts readers and the writer |
| Resend, payment and model keys | Anyone with them can send mail or spend money as the writer |
| Agent keys and MCP tokens | They let software act in the site |
| Live posts and the newsletter | A forged post or send reaches thousands of people at once and can't be taken back |
| Reader privacy | We promise no cookies on the site, no stored IPs, and personal tracking only with consent |

---

## Threats and what AltPress does

| Threat | What AltPress does | Where |
|---|---|---|
| Someone gets a copy of the D1 database | Resend, payment and model keys and every Resend ID are encrypted with AES-256-GCM. The master key is a Worker secret. Agent keys are stored only as hashes | `packages/crypto`, `packages/auth` |
| A tricked AI agent tries to publish, send or spend | Agents only draft. Publish, send, contact loading and deletes go through one approval gate in code. Budgets and a kill switch per agent | `packages/core`, `packages/agents` |
| Hidden instructions in a web page or import ("ignore your rules and email this list") | Text from the web or an import is data. Agents that read the web have no send or publish tools. Agents that send work only from content already in AltPress | `packages/agents` |
| A key leaks | Keys start with `ap_` so leak scanners spot them. Scopes, end dates, "last used" and Revoke. Every action is in the activity log | `packages/auth` |
| A key reaches a model | Never. A tool decrypts the key inside the Worker, makes the call and returns only the result | `packages/agents` |
| Someone with an account (or a stolen session) adds code that runs on every reader page | Site code (D-142) is Owner only and a person only. No key, agent or MCP tool can read or change it. Editors and Authors cannot. The activity log records every change, never the code. The owner ticks a warning before saving a custom snippet, and the content policy opens only as far as the setting needs. Before launch (D-146) only the Google Analytics ID works: Tag Manager and the code boxes are refused and ignored, because a script on a reader page could act as a signed-in owner (the dashboard and the API share the site address) | `packages/core`, `apps/worker` |
| A bad post or embed runs scripts on readers | Posts are stored as Tiptap JSON and rendered on the server. Pasted HTML is cleaned. Embeds come from an allow list. A strict Content Security Policy blocks other scripts | `packages/editor`, `apps/worker` |
| Forged webhooks | Every Resend and payment webhook is checked against its signing secret before it is read. A reader becomes paid only from a signed payment webhook | `apps/worker`, `packages/payments` |
| Password guessing and sign-up spam | No passwords by default (magic links and passkeys). Turnstile on subscribe and login. The rate limiting binding per IP, plus the LoginLimiter Durable Object per email address. Built so far: the sign-in email limit, 3 a minute for each IP and email pair, counted by a fingerprint, and answered like a normal request (D-147) | `packages/auth`, `apps/worker` |
| Forms posted from other sites | Origin check on every change request, plus SameSite cookies | `apps/worker` |
| A role or key does more than it should | Roles and scopes are checked only in `packages/core`. `pnpm test:access` covers every route and tool | `packages/core`, `tests/access/` |
| Re-adding people who left | Unsubscribes and complaints sync back from Resend at once. Nothing re-adds them | `packages/email` |
| Losing everything | D1 Time Travel (30 days), a nightly copy to R2, and the export zip | `packages/exporter` |
| Personal data in logs | Never log emails, magic links, session tokens, keys or IPs. Error reporting to an outside service is off by default | everywhere |

---

## How secrets are stored

For every Resend, payment and model key, and every Resend ID:

1. The plain value exists only in Worker memory, for one request.
2. It is encrypted with AES-256-GCM using the master key, with a fresh 12-byte IV each time.
3. The additional data is the table, the column and the row ID, so a value copied to another row fails to decrypt.
4. The row stores the IV, the encrypted value and the key version.
5. Where we must look a value up (for example a Resend contact ID from a webhook), we store an HMAC fingerprint made with the separate fingerprint key, never the plain value.
6. The dashboard shows only the last 4 characters. A value shorter than 8 characters shows nothing, so a short key is never shown whole.

**Key format.** The master key and the fingerprint key are each 32 random bytes, base64 encoded. The master key lives in a key ring with a version number for each key. New values use the highest version, and each row stores the version it used. The additional data is a JSON list of table, column and row ID, so one part can never run into the next. The code is in `packages/crypto` (D-019).

Worker secrets: the master key, the fingerprint key and the Better Auth secret. The setup command makes them on the owner's own Cloudflare account. They are never in D1, code, logs, fixtures, test snapshots or backups. The setup command holds them for the first deploy in a short-lived file in the owner's own system temp folder, readable only by the owner. It removes the file when the deploy is done, even after a failure (D-068).

**Changing the master key.** The owner runs one command. New values use the new key version. A background job re-encrypts old values, then the old key can be removed.

---

## Sign-in

- Staff: magic link, then passkey as the fast second way. Google and GitHub only if the owner turns them on. Passwords are off unless the owner turns them on.
- Readers: magic link only.
- Magic links expire after 15 minutes and work once.
- Sessions live in D1. The browser holds only a random ID in an HttpOnly, Secure, SameSite=Lax cookie.
- Better Auth keeps a signed copy of the session for 1 minute, so a logout elsewhere can take up to a minute.
- Better Auth IP tracking is off. Better Auth needs `session.ip_address` and `session.user_agent` to exist, so database triggers refuse any value in them (D-022).

---

## Reader privacy

The details are in `docs/ANALYTICS.md` > Privacy and consent. The rules that code must keep:

- No IP address is stored, logged or put on a queue. Anonymous visitors are counted with a daily-rotating hash.
- The reader site script sets no cookies and uses no localStorage or IndexedDB. A known reader's ID stays in that tab's session storage only after they arrive through a consented email link, and only until the tab closes.
- Reader-level tracking (personal pixel, personal link codes, timeline) runs only for subscribers who gave level-2 consent. Everyone else gets the same email with no pixel and no personal codes.
- These rules are about AltPress's own code. If the owner adds Google Analytics, Tag Manager or any code on Settings > Site code (D-142), that code can set cookies and see IP addresses. That is the owner's choice and the owner's duty to get consent. The Site code page says so.
- `pnpm test:privacy` checks all of this.

---

## Security headers (proposed)

On every reader page and the dashboard:

- `Content-Security-Policy`. On reader pages it is `default-src 'none'` (no scripts, and fonts only from the site itself with `font-src 'self'`, D-149) until the owner adds a Google ID or code on Settings > Site code (D-142). Then it opens only what that needs: a pinned start-up script for a Google ID, and inline and https scripts only when the owner adds a custom snippet
- `Strict-Transport-Security`
- `X-Content-Type-Options: nosniff`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `Permissions-Policy` that turns off camera, microphone and location

The dashboard also sends `X-Frame-Options: DENY`.

---

## Dependencies

- Ask before adding any package. Its licence must work with AGPL-3.0.
- Renovate opens update PRs. They go through the same CI as any change.
- A security update to a dependency is shipped as a patch release with a changeset.

---

## When something goes wrong

1. Do not post details of an open security problem in a public issue, PR or session log.
2. Follow `SECURITY.md` in the root: report privately, then fix on a private branch or a GitHub security advisory.
3. Release the fix, then publish the advisory so self-hosters know to run `altpress update`.
