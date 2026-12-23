# API and MCP

The contract for `/api/v1` and the MCP server at `/mcp`. Agents, scripts and the dashboard all depend on it, so read this file before you change a route, a field, an error code or an MCP tool (CLAUDE.md > Hard rules 7).

Everything here is **(proposed)** until the first API session builds it. Once a route or tool ships, it is part of the contract: you can add to it, but you can't remove or rename it in `/v1`.

The generated `openapi.json` and the docs page at `/api/docs` come from the Zod schemas in the code. This file says the rules and the list. If the two disagree, the code is a bug or this file is out of date: fix whichever is wrong in the same PR.

---

## One service layer, three doors

```
dashboard (/admin) ─┐
public API (/api/v1) ┼──> packages/core ──> D1, R2, Queues, Workflows, Resend
MCP server (/mcp) ──┘
```

- Every door calls the same functions in `packages/core` (`createDraft`, `publishPost`, `sendIssue` and so on).
- Roles, key scopes, the approval gate and the activity log live only in `packages/core`. A route or tool never checks permissions on its own and never writes to D1 directly.
- The dashboard uses only `/api/v1`. If the dashboard needs something, the API gets it too.

---

## Sign-in

| Caller | How | Notes |
|---|---|---|
| Dashboard (staff) | Session cookie from Better Auth | HttpOnly, Secure, SameSite=Lax. Every change request also passes an Origin check |
| Reader (free or paid) | Session cookie from a magic link | Only reader routes: their own settings, paid posts |
| Agent or script | `Authorization: Bearer ap_…` | An agent key. Scopes, never a role |
| MCP client (Claude, ChatGPT and others) | OAuth through `workers-oauth-provider` | The owner approves the scopes on AltPress's consent screen |

Agent keys are made in the dashboard, shown once, and stored only as a SHA-256 hash. Each key has scopes, an optional end date, a "last used" time and a Revoke button.

### Scopes (proposed)

| Scope | Lets the key |
|---|---|
| `posts:read` | Read posts, pages and tags, including drafts |
| `drafts:write` | Create and edit drafts. Never a live post |
| `media:write` | Upload images and files |
| `publish:request` | Ask for approval to publish or change a live post |
| `send:request` | Ask for approval to send an issue |
| `subscribers:count` | See subscriber counts only |
| `subscribers:read` | See subscribers with their emails |
| `stats:read` | Read post, issue and list stats |
| `approvals:read` | See the state of approval requests the key made |

No scope lets a key publish, send, delete, change settings or make keys. Those need a person. `pnpm test:access` checks every route and tool against this table.

---

## Conventions

- **Base path:** `/api/v1`. JSON in and out, UTF-8.
- **Field names:** `camelCase`.
- **IDs:** `{prefix}_{24 chars}` from `packages/ids`. The prefix table is in `CLAUDE.md` > Conventions.
- **Times:** ISO 8601 in UTC, for example `2026-12-15T09:30:00Z`.
- **Validation:** Zod on every body, query and path value. The same schema writes the OpenAPI output.
- **Lists:** cursor paging. `?cursor=…&limit=50`. `limit` is 1 to 100, default 50. The answer has `data` and `nextCursor` (`null` on the last page). Never page numbers or offsets.
- **Safe retries:** every `POST` that creates something accepts an `Idempotency-Key` header. The same key within 24 hours returns the first answer and makes nothing new.
- **Rate limits:** per key and per IP. Over the limit, the answer is `429` with a `Retry-After` header.
- **Versioning:** `/v1` only grows. A breaking change needs `/v2` and an approved entry in `docs/DECISIONS.md`.

### Errors

One shape everywhere:

```json
{ "error": { "code": "post_not_found", "message": "No post has this ID.", "field": null } }
```

`message` is plain English and says what to do next. `field` names the input that failed, or is `null`. Codes are stable `snake_case` strings. Add new ones. Never change what an existing code means.

| HTTP | Code | When |
|---|---|---|
| 400 | `invalid_input` | A body, query or path value failed its schema. `field` says which |
| 401 | `not_signed_in` | No session or key, or the key was revoked or ended |
| 403 | `not_allowed` | The role or key scope does not cover this action |
| 404 | `not_found` (or a specific one, such as `post_not_found`) | Nothing with this ID that this caller can see |
| 409 | `conflict` | The thing changed since it was read, for example two people editing one draft |
| 409 | `already_sent` | The issue was already sent. It is never sent twice |
| 409 | `idempotency_key_reused` | The same key came with a different body |
| 422 | `resend_not_connected` | A send was asked for before Resend was set up |
| 429 | `rate_limited` | Too many requests. See `Retry-After` |
| 502 | `provider_error` | Resend, a payment provider or AI Gateway failed. Safe to retry later |
| 500 | `internal_error` | Our bug. The activity log and Workers Logs have the details |

---

## Actions that wait for a person

Publishing or changing a live post, sending an issue, creating Resend segments, topics or broadcasts, loading contacts, and deleting or merging data all go through the approval gate in `packages/core`.

- When a person with the right role does it in the dashboard, it runs. The dashboard's own confirm step is the approval.
- When a key or an MCP client asks, AltPress makes an approval request (`apr_…`) and answers `202` with `{ "approval": { "id", "status": "waiting" } }`. Nothing else happens yet.
- The owner or an editor sees the full text, who gets it, how many people, when and from which address, and picks Approve, Edit first or Reject.
- On Approve, the Workflow carries on. On Reject, the request closes. Both go in the activity log.
- `pnpm test:approval` proves that no key, scope or MCP tool can skip this.

---

## Routes in the MVP (proposed)

Each route lists the role or scope it needs. "Staff" means Owner, Editor or Author, with the limits in `CLAUDE.md` > Conventions > Roles.

### Posts and pages

| Method and path | Does | Needs |
|---|---|---|
| `GET /posts` | List posts and pages, filtered by status, tag, author. Built so far: `status` (`draft`, `scheduled` or `published`) and `q` (a search in titles and subtitles). The `tag` filter (a tag's `slug`) and the `category` filter (a category's `slug`) are built. The author filter is not | Staff, or `posts:read` |
| `GET /posts/{id}` | One post, as Tiptap JSON plus rendered HTML | Staff, or `posts:read` |
| `POST /posts` | Create a draft. Body `{ title, subtitle?, content?, tags?, categoryId?, coverMediaId? }`, where `content` is a Tiptap document. Always a draft that goes nowhere. Accepts `Idempotency-Key` | Staff, or `drafts:write` |
| `PATCH /posts/{id}` | Edit a post. Body `{ title?, subtitle?, content? }`, at least one | Owner, Editor (any post). Author (own drafts). Key with `drafts:write` (drafts that this key made) |
| `POST /posts/{id}/publish` | Publish now or at a time | Owner, Editor, or Author if allowed. With `publish:request`: makes an approval request |
| `POST /posts/{id}/unpublish` | Take a live post down | Owner or Editor |
| `DELETE /posts/{id}` | Delete (hidden at once, kept in the trash for 30 days) | Owner or Editor. Never a key |
| `GET /posts/trash` | The trash: deleted posts, newest deletion first | Owner or Editor. Never a key |
| `POST /posts/{id}/restore` | Bring a deleted post back, as a draft | Owner or Editor. Never a key |
| `GET /tags`, `POST /tags`, `PATCH /tags/{id}`, `DELETE /tags/{id}` | List, create, rename and delete tags. Built: see below | List and create: staff, or `posts:read` / `drafts:write`. Rename and delete: Owner or Editor only |
| `GET /categories`, `POST /categories`, `PATCH /categories/{id}`, `DELETE /categories/{id}` | List, create, rename and delete categories. Built: see below | List: staff, or `posts:read`. Create, rename and delete: Owner or Editor only |
| `POST /media` | Upload a picture to R2. Built: see below | Staff, or `media:write` |
| `GET /media` | The library: uploaded pictures, newest first. Built: see below | Staff, or `media:write` |

`GET /posts` answers `{ "data": [{ id, kind, title, subtitle, slug, status, delivery, createdBy, scheduledAt, publishedAt, createdAt, updatedAt }], "nextCursor", "counts": { all, draft, scheduled, published } }`, newest edit first. `delivery` is `none`, `web`, `email` or `both`. `createdBy` is `person` or `agent`. The text is not in a list. `counts` do not change with `status` or `q`. An author sees only their own posts, and deleted posts are never listed. `POST /posts` answers `201` with the same fields. The same `Idempotency-Key` from the same person gives `200` with the first draft. Built so far: these two routes, for a signed-in person or an agent key (`Authorization: Bearer ap_…`) with the scope in the table.

`GET /posts/{id}` answers the same fields plus `content` (the Tiptap JSON). Built so far without the rendered HTML (the renderer comes with the editor). A post the caller may not see, or that was deleted, is `404`. `POST /posts/{id}/publish` (empty JSON body) makes the post live at once for an Owner or Editor and answers `200` with the post (`status` `published`, `publishedAt` set, `delivery` `web` if it was `none`). Publishing a live post again changes nothing. An Author gets `403` (the owner setting that lets authors publish does not exist yet). For a key with `publish:request` the answer will be `202 { "approval": { "id", "status": "waiting" } }` and the post does not change. A key with `publish:request` gets this `202` over HTTP now. A key without the scope gets `403 not_allowed` and no request is made. A key can never call `unpublish` (`403`). When a person approves the request, the post goes live (once). Reject leaves it a draft. `POST /posts/{id}/unpublish` (Owner or Editor) sets the post back to a draft with `delivery` `none`. A post that is not live is `409 conflict`. **Scheduling.** The publish body may hold `{ "scheduledAt": "2026-12-18T07:00:00Z" }` (ISO 8601). The time must be in the future and within one year (`400 invalid_input`, field `scheduledAt`, if not). A person with the right role gets `200` with the post (`status` `scheduled`, `scheduledAt` set, nothing live). A key with `publish:request` still gets `202`, and the request holds the time: `{ "approval": { "id", "status": "waiting", "scheduledFor" } }`. Asking again with another time replaces the older waiting request from the same key. A live post cannot be scheduled (`409`). When a person approves, the post becomes `scheduled` (or goes live at once if the time has passed by then). At the time a Workflow makes the post live, and a cron every 5 minutes catches any miss, so a post can be up to 5 minutes late in the worst case. `POST /posts/{id}/unschedule` (Owner or Editor, empty JSON body) puts a scheduled post back to a draft (`409` if it is not scheduled). A key can never call it. Editing a scheduled post by a key is refused, as for a live post.

**Tags.** Every post in an API answer has `tags`: a list of `{ id, name, slug }` (at most 5), in the order the writer gave them. `POST /posts` and `PATCH /posts/{id}` take `tags`, a list of tag names. On `PATCH` the list replaces the tags the post has now, and `[]` removes them all. A name that is new makes a new tag. Names are trimmed, extra spaces are collapsed, and a name can be at most 40 characters and must hold a letter or number (any script). Two names with the same address (`slug`: lower case, words joined with a dash, so "Home Loans" and "home-loans") are one tag, and the first spelling stays. More than 5 tags, a name that is not text, or a bad name is `400 invalid_input`, field `tags`, and nothing changes. Tags are saved in the same step as the edit. Changing the tags of a live post changes the live page. `GET /posts?tag={slug}` lists only posts with that tag (the counts at the top do not change). `GET /tags` answers `{ "data": [{ id, name, slug, postCount }] }` by name, up to 500. `postCount` counts only live posts. `POST /tags` takes `{ "name" }` and answers `201` with `{ id, name, slug }`, or `200` with the tag that was there already. Staff and keys with `posts:read` can list. Staff and keys with `drafts:write` can make tags. Making a tag is written to the activity log ("Made a tag"). A tag that no post uses stays in the list.

**Filter by category, and a category on a new draft.** `GET /posts?category={slug}` lists only posts in that category. A name works as well ("Home Loans" and `home-loans` are one address). A category nobody has gives an empty list. A value that is not a name (empty, over 40 characters, no letter or number) is `400 invalid_input`, field `category`. It works with `status`, `q`, `tag` and the paging, and the counts at the top do not change. `POST /posts` also takes `categoryId` (an existing category ID, or `null` for none), the same value `PATCH /posts/{id}` takes. An ID that is not a category is `400 invalid_input`, field `categoryId`, and no draft is made. A key with `drafts:write` may choose the category of a draft it makes.

**A cover on a new draft.** `POST /posts` also takes `coverMediaId` (the ID of an uploaded picture, or `null` for none), the same value `PATCH /posts/{id}` takes. An ID that is not an uploaded picture is `400 invalid_input`, field `coverMediaId`, and no draft is made. A key with `drafts:write` may use it. The answer shows `cover`.

**Categories.** A post has at most one category. Every post in an API answer has `category`: `{ id, name, slug }` or `null`. `PATCH /posts/{id}` takes `categoryId`: a category ID to put the post in it, or `null` to take it out. An ID that is not a category is `400 invalid_input`, field `categoryId`, and nothing changes. The same people who may edit the post may pick (an Author on their own draft, a key with `drafts:write` on a draft it made). Changing the category of a live post changes the live page. `POST /posts` does not take it yet. `GET /categories` answers `{ "data": [{ id, name, slug, postCount }] }` by name, up to 200. `postCount` counts only live posts. `POST /categories` takes `{ "name" }` (the same rules as a tag name: at most 40 characters, a letter or number) and answers `201` with `{ id, name, slug }`, or `200` with the category that was there already. Only an Owner or an Editor can make one, so a key never can, and a category is never made by naming it on a post. Making one is written to the activity log ("Made a category"). 

**Rename and delete a tag or a category.** `PATCH /tags/{id}` and `PATCH /categories/{id}` take `{ "name" }` (the same rules as when it is made) and answer `200` with `{ id, name, slug }`. The address (`slug`) follows the name, and the old address redirects to the new one on the reader site (`302`, so a rename back works). A name whose address another tag (or category) has is `409 conflict`, field `name`. Changing only the spelling ("home loans" to "Home Loans") keeps the address. `DELETE /tags/{id}` and `DELETE /categories/{id}` answer `204`. Only the label goes: every post stays, and just loses the tag or the category (drafts too). Only an Owner or an Editor may, so a key never can, and an Author gets `403`. An unknown ID is `404`. Both are written to the activity log (`tag.renamed`, `tag.deleted`, `category.renamed`, `category.deleted`) with the ID and a count, never the name. A change to a label that a live post has changes the live pages, the sitemap and the search index.

**Cover picture and author.** Every post in an API answer has `cover` (`{ id, url, width, height }` or `null`) and `author` (`{ id, name }` or `null`). `PATCH /posts/{id}` takes `coverMediaId` (the `id` of a picture from `POST /media`, or `null` to take the cover off) and `authorId` (a team member's ID, or `null` for no author). A cover that is not an uploaded picture is `400 invalid_input`, field `coverMediaId`. An author must be an Owner, Editor or Author, else `400`, field `authorId`. An Author may only name themselves (`403` otherwise). An agent key can never set the author (`403`, even with `null`), because who signs a post is a person's decision. A key with `drafts:write` may set the cover on drafts it made. A new post has no cover and no author, and `POST /posts` does not take them. `GET /authors` answers `{ "data": [{ id, name }] }` (Owner, Editor and Author, by name, never emails) for staff with a session. A key gets `403`. The reader site shows the cover above the title and "By {name}" before the date.

**Search fields and the address.** Every post in an API answer has `seoTitle` and `seoDescription` (text, `""` when not set). `PATCH /posts/{id}` takes `seoTitle` (up to 120 characters), `seoDescription` (up to 320) and `slug`. An empty `seoTitle` or `seoDescription` goes back to the default: the post title, and the start of the text. A `slug` is lower case letters, numbers and single dashes, up to 60 characters (`400 invalid_input`, field `slug`, if not, or if the site uses the address, such as `admin`, `api` or `media`). It can change only while the post is a draft or scheduled. A live post keeps its address so links keep working: `409 conflict`, field `slug`, unless the same address is sent. An address that another post has (a deleted post keeps its address too) is `409 conflict`, field `slug`. Take a post down to change its address. These fields change the live page of a live post. The reader site uses them in `<title>`, the description meta tag and link previews. A post with a cover picture shares it as the preview image (`og:image`, as a full address from `SITE_URL`). `POST /posts` does not take these fields.

`POST /media` takes a form (`multipart/form-data`) with one field, `file`, and a `Content-Length` header (a browser or `curl -F` adds it). It answers `201 { "id", "url", "filename", "contentType", "size", "width", "height" }`. `url` is `/media/{id}`, an address on the same site. The type comes from the first bytes of the file, never from its name or header. JPEG, PNG, GIF and WebP are accepted. SVG, AVIF and everything else are `400 invalid_input` (field `file`). A file over the limit, an empty file, a missing `file` field, a body that is not a form, and a missing `Content-Length` are all `400 invalid_input`, field `file`. The limit is 10 MB. The owner can change it with the setting `media.maxbytes` (in bytes, never more than 50 MB). A reader or no sign-in is `403` or `401`. A key without `media:write` is `403`. The upload is written to the activity log as "Added a picture" (the file name is not logged). `GET /media/{id}` (no sign-in) sends the original file with `cache-control: public, max-age=31536000, immutable`, an `etag` (it answers `304` to `If-None-Match`), `x-content-type-options: nosniff` and a locked-down `content-security-policy`. An address that is not a picture ID is `404`. Pictures are public to anyone who knows the address, even if only a draft uses them. The address cannot be guessed. Files are stored as uploaded. `GET /media/{id}?w={width}` (no sign-in) sends a smaller WebP copy: `w` must be 400, 800, 1200 or 1600 (anything else is `400`), and a copy is never bigger than the original. It has the same `cache-control` as the original. If the copy cannot be made (the Images service fails, or the site has no Images binding), the original file is sent instead with `200`, the saved type, and `cache-control: public, max-age=60`, and nothing is kept in the Worker cache. The answer is `502` only if the original cannot be read either. Post pages on the reader site use these copies in `srcset`. Feeds, email and Markdown keep the original address. There is no delete route for pictures yet. The words `media`, `authorize` and `oauth` can no longer be a post address.

`GET /media` (query `limit`, 1 to 100, default 24, and `cursor`) answers `{ "data": [{ "id", "url", "filename", "contentType", "size", "width", "height", "createdAt" }], "nextCursor" }`, newest first. Whoever may upload may list (staff, or a key with `media:write`). A reader or any other key gets `403`. Pictures are public on the site anyway (`/media/{id}`). There is no delete and no search yet.

`PATCH /posts/{id}` answers `200` with the post (no text, like the list). The address (`slug`) changes only as described below. Only `title`, `subtitle`, `content`, `tags`, `coverMediaId`, `authorId`, `categoryId`, `seoTitle`, `seoDescription` and `slug` can be sent, and an unknown field (such as `status`) is `400`. An Author or a key may not change a live or scheduled post (`403`). A key may not change a draft that a person made (`403`). Any waiting request to publish that post is closed first (it shows as `rejected`, with no decider), so a person never approves text that changed. Ask again to get a new request. `DELETE /posts/{id}` answers `204`. The post is hidden from every route at once (`404`) and its waiting publish requests are closed. **Trash.** A deleted post stays in the trash for 30 days. `GET /posts/trash` (query `limit` up to 100 and `cursor`) answers `{ "data": [the post fields plus "deletedAt" and "purgeAt"], "nextCursor" }`, the most recent deletion first. `purgeAt` is `deletedAt` plus 30 days. `POST /posts/{id}/restore` (empty JSON body) answers `200` with the post. It always comes back as a **draft** with `delivery` `none` and no times, even if it was live or scheduled, so nothing goes live without a person publishing it again. A post that is not in the trash is `404`. An Author gets `403` and a key gets `403` on both routes, whatever its scopes. The 5-minute cron removes posts that were deleted 30 days ago or more, for good (the post, its tag links and nothing else; the activity log keeps the entry `post.purged`). There is no route to empty the trash early.

**Keys on the routes.** Send `Authorization: Bearer ap_…`. Posts routes and `GET /approvals` accept a key. Every other route answers a key with `401 not_signed_in`, the same as for no sign-in (settings, keys, activity, approve and reject). A key that is unknown, revoked or past its end date also gets `401`, with the same words, so a caller cannot tell which. A request that shows a key is judged as a key: a cookie sent with it is never used, even when the key is bad. Core checks the key's scopes on every call, so a missing scope is `403 not_allowed`. Create routes keep `Idempotency-Key` per key.

### Newsletter

`GET /e/c/{issue}/{n}` is not part of `/api/v1` and not for people to call. Every web link in a sent email goes through it (D-091). It counts the click for the issue, then answers `302` with the address the writer linked (from our own table, never from the request). It sets no cookie, keeps no address and no time, and says `Cache-Control: no-store`. An unknown issue or link number is `404`. A `HEAD` request is never counted as a reader.

| Method and path | Does | Needs |
|---|---|---|
| `GET /subscribers` | List subscribers (built, see below) | Owner, Editor (see only), or `subscribers:read` |
| `GET /subscribers/count` | Counts by status (built; topics come later) | Owner, Editor, or `subscribers:read` for now (`subscribers:count` alone is not enough yet) |
| `GET /subscribers/export.csv` | The whole list as a CSV file (built, see below) | Owner only |
| `DELETE /subscribers/{id}` | Erase one reader (built, see below) | Owner only, never a key |
| `GET /subscribers/{id}` | One subscriber, with consent and timeline | Owner, Editor |
| `POST /subscribers/import` | Import a CSV (starts a Workflow, makes an approval request for loading contacts) | Owner |
| `GET /topics` | The newsletter topics (built, see below) | Owner, Editor, or a key with `subscribers:read` or `send:request` |
| `POST /topics` | Make a topic in Resend and keep it (built, see below) | Owner only. Never a key |
| `GET /issues` | List sends (built, see below) | Owner, Editor, or a key with `posts:read` for now (`stats:read` alone is not enough yet) |
| `POST /issues` | Queue an email of a live post (built, see below) | Owner, Editor. With `send:request`: makes an approval request |
| `GET /issues/sender-check` | Is the sender address on a domain Resend has verified? Advice only (built, see below) | Owner, Editor. Never a key |
| `POST /issues/{id}/cancel` | Stop a send that has not begun (built, see below) | Owner, Editor. Never a key |
| `POST /issues/{id}/retry` | Start a failed or cancelled send again (built, see below) | Owner, Editor. Never a key |
| `POST /issues/test` | Send a post as a test email to the signed-in person's own address (built, see below) | Owner, Editor. Never a key |

`GET /subscribers` takes `status` (`confirmed` is the default, then `pending`, `unsubscribed`, `bounced`, `complained`), `cursor` and `limit` (1 to 100, default 50). It answers `{ "data": [{ id, email, status, source, joinedAt, confirmedAt, readingInsights }], "nextCursor" }`, newest first. `joinedAt` is when they asked to join and `confirmedAt` is when they clicked the confirm link (`null` until then). `readingInsights` is `true` when the reader ticked the box on the confirm page and has not taken it back, and `false` otherwise (D-092). Nothing reads it yet: no email carries a personal pixel or code. There is no IP address, token or Resend ID in the answer. `GET /subscribers/count` answers `{ "total", "byStatus": { pending, confirmed, unsubscribed, bounced, complained } }`, with zero for an empty status. Each issue in the list also has `delivery`: `{ delivered, bounced, complained }`, counts of what Resend reported about its emails (D-086). They are all 0 until Resend reports. `bounced` counts hard (permanent) bounces only; a soft bounce, a delay, an open and a click are not counted. A call that Resend sends again is counted once. The answers that make or change one issue (`POST /issues`, `cancel`, `retry`) have no `delivery` and no `clicks`. Each issue in the list also has `clicks`: `{ counted, filtered }`, how many times readers clicked a web link of the email (D-091). `filtered` clicks look like a mail scanner (the browser name says so, the network is a data centre, the request is not a plain GET, or it came in the first 5 seconds after the send) and are not in `counted`. Both are 0 until someone clicks, and a count is of clicks, not of readers. There are no opens: an open pixel needs the reader's consent, so it waits for the consent piece. Both answers say `Cache-Control: no-store`. An author gets `403`. A key may only read: a key with `subscribers:read` works, a key without it is `403 not_allowed`, and a key on any other method is `401`. A bad `status`, `limit` or `cursor` is `400 invalid_input` with the `field`.

`GET /subscribers/export.csv` sends every reader of every status as a file (`text/csv`, an attachment named `subscribers-YYYY-MM-DD.csv`), oldest first, in pages of 500 so a long list is never held in memory whole. The columns are `id,email,status,source,joined_at,confirmed_at,reading_insights` (`yes` or `no`). A cell that starts with `=`, `+`, `-` or `@` gets a `'` in front, so a spreadsheet does not run it as a formula. Only the Owner may call it: an Editor and a key get `403 not_allowed` (D-094). Each download writes the log entry `subscribers.exported` with the number of rows and no address. `DELETE /subscribers/{id}` erases one reader and answers `{ "ok": true }`. It removes the contact in Resend first. If Resend fails the answer is `502 email_failed` and nothing changed here, so the call can be repeated. A contact that Resend no longer has counts as removed. Then, in one batch, it deletes the reader and every consent answer, and keeps a one-way stamp of the address. The log entry `subscriber.erased` holds the reader's ID and old status, never the address. A reader who was never made a Resend contact needs no Resend key. A reader who was, with no Resend key saved, gives `409 conflict`. An unknown ID or one that is not an ID is `404 not_found`. A key gets `401` here, because keys may only read this route.

`GET /exports/site.zip` sends the whole site as one zip (`application/zip`, an attachment named `site-export-YYYY-MM-DD.zip`). The zip is built while it downloads, one file at a time. Nothing is saved on the site (D-095). It holds `README.txt`, `posts/{slug}.md` and `.json`, `pages/{slug}.md` and `.json`, `media/{id}.{ext}`, `media.json`, `subscribers.csv` (the same columns as `GET /subscribers/export.csv`), and `topics.json`. Drafts and posts in the trash are included, and the files say which (`status`, `in_trash`). A picture whose file is gone from storage is left out and listed in `missing-pictures.txt`. No key, no Resend ID and no secret goes in the zip. Only the Owner may call it: an Editor gets `403 not_allowed`, a key or no sign-in gets `401`. A site with more than 65,535 files or about 4 GB of pictures is `409 export_too_large` and nothing is sent. Each download writes the log entry `export.created` with counts only. `GET /exports/summary` answers `{ posts, media, mediaBytes, subscribers, problem }`. `problem` is the same sentence as the `409` message, or `null`. It is not an export and writes no log entry.

`GET /backups` answers `{ "data": [{ date, size, madeAt }], "keep", "hourUtc" }`, newest first. `date` is a UTC day such as `2026-12-23`, `size` is in bytes, `keep` is how many are kept and `hourUtc` is the hour after which the clock makes the night's backup (D-096). `GET /backups/{date}` sends that backup as a zip (`application/zip`, an attachment named `altpress-backup-{date}.zip`) and writes the log entry `backup.downloaded`. A date with no backup, or text that is not a date, is `404 not_found`. Only the Owner may call either route: an Editor gets `403 not_allowed`, a key or no sign-in gets `401`. Both say `Cache-Control: no-store`. The backups themselves are made by the clock, not by a route, so there is no way to start one by hand yet.

`POST /imports/substack/posts` brings in one post from a Substack export. The body is `{ sourceId, title, subtitle?, slug?, html }` and nothing else. `sourceId` is Substack's own `post_id` (like `123.my-post`); `html` is the post file from the zip, at most 2,000,000 characters. The server turns the HTML into a post document (scripts, frames, forms, buttons, styles, unsafe links and the subscribe box are dropped), copies each picture into AltPress storage, and saves a **draft**. It never publishes or sends. It answers `201` with `{ "data": { postId, redirect, created: true, pictures: { copied, failed, skipped } } }`. `redirect` is the old address kept for the post (`/p/{slug}`), or `null` when the slug is not a plain slug. Once the post is published, a reader who opens that old address gets a permanent redirect (`301`) to the post, as long as nothing on the site answers at that address (D-098). A draft, a scheduled post and a post in the trash give `404`. A second call for the same post also keeps the redirect if it is missing, so posts imported before redirects existed get theirs. The `sourceId` is the idempotency key (`substack:{sourceId}`): a second call for the same post answers `200` with `created: false` and the first draft's `postId`, and fetches nothing. The slug is the old Substack address if it is free. Pictures are fetched only over https from Substack's own picture hosts, at most 30 for each post, and a picture that cannot be fetched or is not a JPEG, PNG, GIF or WebP is left out of the post (`failed`), never linked from Substack. A bad body is `400 invalid_input` with the `field`. Only the Owner may call it: an Editor gets `403 not_allowed`, a key or no sign-in gets `401`. D-097.

`POST /imports/wordpress/posts` brings in one post from a WordPress export file (WXR). The body is `{ siteUrl, sourceId, title, slug?, path?, tags?, category?, html }` and nothing else. `siteUrl` is the old site's address from the file (`wp:base_blog_url`), `sourceId` is WordPress's `wp:post_id`, `path` is the old address of the post (like `/2020/05/my-post/`), `tags` is a list of names (at most 5 are kept, a name that is not usable is left out), `category` is one name (made if it is new) and `html` is the post body, at most 2,000,000 characters. The server turns the HTML into a post document, copies each picture into AltPress storage, and saves a **draft**, whatever the post's status was on WordPress. It never publishes or sends. The answer is the same as for Substack: `201` with `{ "data": { postId, redirect, created: true, pictures: { copied, failed, skipped } } }`. `redirect` is the old `path` kept for the post, or `null` when it is empty, is not a plain path, or is the same as the new address. The `sourceId` and the site's host make the idempotency key (`wordpress:{host}:{sourceId}`): a second call answers `200` with `created: false`, fetches nothing, and keeps the redirect if it is missing. Pictures are fetched only over https from the host of `siteUrl` (with or without `www`). A relative address is read against `siteUrl`. A redirect to another host, a port, a password and an IP address are refused. At most 30 pictures for each post. A `siteUrl` that cannot be used (no web address, an IP address or `localhost`) is `400 invalid_input` with `field: "siteUrl"`. Only the Owner may call it: an Editor gets `403 not_allowed`, a key or no sign-in gets `401`. D-099.

`POST /issues` takes `{ "postId", "scheduledAt"?, "topicId"? }` and an optional `Idempotency-Key` header. Every email goes to one topic (D-090). With `topicId` the email goes to that topic (`400 invalid_input`, field `topicId`, if no topic has that ID). Without it, the only topic is used when the site has exactly one, so a script written before topics keeps working. With no topic the answer is `409 conflict` ("Add a topic in Settings, Email sending, first."), and with several topics and none named it is `400` ("Choose a topic for this email.", field `topicId`). A key's request keeps the topic, and approving it queues the issue for that topic. `scheduledAt` is ISO 8601, in the future and within a year. An Owner or Editor gets `201` with `{ id, postId, postTitle, status, scheduledFor, sentAt, recipientCount, failure, createdAt }`. `status` is `queued`, then `sending` while the send runs (a send that waits for its time is `sending` too, and `scheduledFor` is in the future), then `sent`, `failed` or `cancelled`. The send starts by itself: it waits for `scheduledFor` if there is one, makes the Resend broadcast and sends it. `sentAt` and `recipientCount` (confirmed readers at that moment) are `null` until it is sent. `failure` is one plain sentence when `status` is `failed`, and an empty string otherwise. A post is emailed once: a failed or cancelled issue is started again with `POST /issues/{id}/retry`, not with a new issue. A key with `send:request` gets `202` with `{ "approval": { id, status: "waiting", scheduledFor } }` and nothing is queued until a person approves it (the approval has `kind` `issues.send`, `targetType` `post`). Approving queues the issue. If the post is edited or deleted first, the waiting request is closed. The same `Idempotency-Key` from the same caller gives back the same issue. A post is emailed once: asking again is `409 conflict`. `409 conflict` also means: the post is not live, nobody has confirmed yet, Resend is not connected (key, segment and sender address), or no postal address is saved yet (D-088). A test email (`POST /issues/test`) does not need the address. A page, a deleted post or an unknown ID is `404`. An Author and a key without `send:request` get `403`. `GET /issues/sender-check` answers `200` with `{ "state", "domain", "message" }`. `state` is `ok`, `not_verified` (Resend lists the domain but it is not verified), `unknown_domain` (Resend does not list it; a parent domain does not count), `test_domain` (`resend.dev`, which Resend delivers only to your own address) or `not_set_up` (no key or no sender address yet). `message` is one plain sentence and never holds the key. It asks Resend once with the saved key, except for `test_domain` and `not_set_up`. It is advice and blocks nothing: Resend has the last word. An Owner or an Editor only: an Author and a key get `403`, a visitor `401`. If Resend cannot answer, the answer is `502` with the code `email_failed`. `POST /issues/{id}/cancel` (no body needed, send `{}`) stops a send that has not begun to go out, for example one that waits for its time. It answers `200` with the issue, now `status` `cancelled` (the table keeps `failed` and a cancel time). Once the send has begun, the answer is `409 conflict` ("The email is already going out, so it cannot be cancelled."): the send lock decides, so an email on its way is never half cancelled. An issue that was sent, failed or cancelled is `409`. Cancelling twice is `409`. `POST /issues/{id}/retry` starts a `failed` or `cancelled` issue again as a new try and answers `200` with the issue, `queued`. A send that may have gone out is not sent twice: the run asks Resend whether the broadcast is still a draft first. An issue that is not `failed` or `cancelled`, or was sent, is `409`. A time that has passed means the retry sends at once. Both are for a person only: an Owner or an Editor. An Author, a key and a visitor get `403` or `401`, an unknown ID is `404`. The activity log records `issue.cancelled` and `issue.retried`. `POST /issues/test` takes `{ "postId" }` and nothing else (an address in the body is `400`). It sends the post, rendered as the newsletter email, to the address of the person who is signed in, with the subject "[Test] " and the title. It answers `200` with `{ "sent": true }`. The unsubscribe link in the test points to the home page, because Resend makes the real one for each reader. A draft or a live post may be tested. A page, a deleted post or an unknown ID is `404`. An Author, a key and a visitor get `403` or `401`. If Resend cannot take the mail (for example it is not set up), the answer is `502` with the code `email_failed` and a plain sentence. A person may send 10 tests in any hour (D-087). The 11th is `429 rate_limited` with `Retry-After` in seconds and a sentence that says how many minutes to wait. The count comes from the activity log (`issue.test_sent` of that person), so only tests that were sent count and a refused one adds nothing. A test is not an issue: it queues nothing, needs no approval and never reaches a reader. The activity log records `issue.test_sent` (no address). The answer says `no-store`. `GET /topics` answers `200 { "data": [{ id, name, description, defaultSubscription, createdAt }] }`, oldest first, at most 20 (the most a site may have, so there is no cursor). `defaultSubscription` is `opt_in` (every reader gets it until they leave) or `opt_out` (only readers who ask). The Resend topic ID is never in an answer. An Author gets `403`, a visitor `401`. `POST /topics` takes `{ "name", "description"?, "defaultSubscription" }` (nothing else) and answers `201` with the same fields. The name is 1 to 50 characters on one line (runs of spaces and line breaks become one space), the description at most 200 characters on one line, and two names that differ only by letter case count as the same name (`409 conflict`, field `name`). All checks run before Resend is asked, so a refused topic is never made there. It then makes one public topic in the owner's Resend account with the saved key, and keeps it with its Resend ID encrypted. `defaultSubscription` cannot be changed afterwards, because Resend does not allow it. No Resend key saved is `422 resend_not_connected`. Resend refusing or not answering is `502 email_failed` and nothing is saved. A site may have 20 topics (`409`). Only the owner may make one: an Editor, an Author and a key get `403`, a visitor `401`. The activity log records `topic.created` (name and default, never the Resend ID). `GET /issues` takes `cursor`, `limit` (1 to 100, default 50) and `postId` (only the issue of that post) and answers `{ "data": [issue], "nextCursor" }`, newest first. Both answers say `Cache-Control: no-store`.

### Agent door, analytics and settings

| Method and path | Does | Needs |
|---|---|---|
| `GET /approvals` | List approval requests. Query: `status` (`waiting` is the default, or `approved`, `rejected`, `all`), `cursor`, `limit` | Owner, Editor, or `approvals:read` (own requests only). Built so far: staff with a session, or a key with `approvals:read` (its own requests only) |
| `POST /approvals/{id}/approve`, `/reject` | Decide. Send `{}` as the JSON body | Owner, Editor. Never a key (a key gets `401`) |
| `GET /analytics/posts/{id}`, `/issues/{id}`, `/list` | Stats | Owner, Editor, or `stats:read` |
| `GET /activity` | Activity log, newest first. Query: `who` (`user`, `agent_key` or `system`), `kind` (the first word of the action, such as `post`), `days` (1, 7, 30 or 365), `cursor`, `limit` | Owner. Never a key |
| `GET /keys`, `POST /keys`, `DELETE /keys/{id}` | Agent keys | Owner. Never a key |
| `GET /team`, `POST /team`, `PATCH /team/{id}`, `DELETE /team/{id}` | The team. Built: see below | Owner. Never a key |

`GET /activity` answers `{ "data": [{ id, at, actorType, actorId, actorName, action, targetType, targetId, details }], "nextCursor" }`. `actorName` is the person's or key's name, or `null` when we no longer have it. `details` never holds a secret, an email, a link or an IP address. Search, the export and the one-year keep rule are not built yet.

`GET /approvals` answers `{ "data": [{ id, kind, status, targetType, targetId, title, willHappen, preview, requestedBy: { type, id, name }, scheduledFor, decidedAt, createdAt, expiresAt }], "nextCursor", "counts": { "waiting" } }`, newest first. `scheduledFor` is the time a request to publish asks for, or `null` for "at once". `status` is `waiting`, `approved`, `rejected` or `expired` (a waiting request that ran out after 7 days). `preview` is plain text from the requester: show it as text, never as HTML. `approve` and `reject` answer `200` with the request. A request that was decided before, or that ran out, is `409 conflict`. Approving only records the decision. Each gated action carries on from it when it is built. `kind` is `posts.publish` or `issues.send` for now.

`POST /keys` takes `{ "name", "scopes", "expiresAt"? }` (`expiresAt` is an ISO 8601 time in the future, or `null`). It answers `201` with the key and, once, its `secret` (`ap_` and 40 letters and digits). The answer has `Cache-Control: no-store`. `GET /keys` lists the keys that are not revoked, newest first, as `{ "data": [{ id, name, lastFour, scopes, expiresAt, lastUsedAt, createdAt }] }`. It never holds a secret. `DELETE /keys/{id}` revokes a key and answers `204`. A key that is unknown or already revoked is `404 not_found`. `POST /keys` does not replay on an `Idempotency-Key`, because a replay would have to store the secret (D-028).

`GET /team` answers `{ "data": [{ id, name, email, role, createdAt }], "roles": ["editor", "author"] }`: the Owner first, then the others by name, up to 200, with `Cache-Control: no-store`. A reader (a person who is not on the team) is never listed. `POST /team` takes `{ "name", "email", "role" }` and answers `201` with the person. `role` is `editor` or `author`: the Owner role cannot be given, so there is one Owner. The name is trimmed (up to 100 characters) and the email is trimmed and made lower case. A bad value is `400 invalid_input` with the `field`. An address that is on the team already is `409 conflict`, field `email`. A reader with that address (a subscriber, later) is moved up to the role and keeps the same ID. Nothing is sent: the person asks for a sign-in link on the sign-in page, and the link works because the account now exists. `PATCH /team/{id}` takes `{ "role" }` (`editor` or `author`) and answers `200` with the person. `DELETE /team/{id}` answers `204`: the person becomes a reader and every session they have is ended. Nothing is deleted, so their posts and the activity log keep their name. The Owner cannot be changed or removed (`409 conflict`). A person who is not on the team is `404`. Better Auth keeps a signed copy of the session in a cookie for up to a minute, so a role change or a removal can take up to a minute to reach a browser that is signed in. Each change is written to the activity log (`team.added`, `team.role_changed`, `team.removed`) with the role and never the email address.
| `GET /settings`, `PATCH /settings` | Site settings, Resend connection | Owner. Never a key |
| `PUT /settings/email/resend-key` | Test a Resend key with Resend, then save it encrypted. Body `{ "apiKey" }`. Answers `{ connected, keyLastFour }`. A wrong or send-only key is `400 invalid_input` with field `apiKey` and nothing is saved | Owner. Never a key |
| `GET /settings/email/webhook` | Whether the Resend webhook signing secret is saved. Answers `{ connected, secretLastFour }` | Owner |
| `PUT /settings/email/webhook` | Save the signing secret from Resend, encrypted. Body `{ "signingSecret" }` (must start with `whsec_`). Answers `{ connected, secretLastFour }`. A value of the wrong shape is `400 invalid_input` | Owner. Never the secret |
| `GET /settings/email/segments` | The segments in the owner's Resend account, `{ data: [{ id, name }] }`. `422 resend_not_connected` before a key is saved | Owner. Never a key |
| `GET /settings/email/domains` | The sending domains with their DNS records and status, `{ data: [{ id, name, status, records }] }`. `422 resend_not_connected` before a key is saved | Owner. Never a key |

The `email` group of `GET /settings` and `PATCH /settings` also has `postalAddress` (D-088): the sender's postal address as plain text, 1 to 5 lines of up to 120 characters, joined by `\n`. It is empty until saved. A bad value is `400 invalid_input` with `field: "postalAddress"`. Every email to readers prints it in the footer, and `POST /issues` is `409 conflict` until it is saved. `GET /settings` also answers `"botCheck": { enabled, siteKey, secretLastFour }`. `PUT /settings/bot-check` takes `{ "siteKey", "secretKey" }` (Owner only), tests the secret key with Turnstile and saves it encrypted only if Turnstile accepts it (`400 invalid_input`, field `secretKey`, if not; `502 provider_error` if Turnstile cannot be reached). `DELETE /settings/bot-check` turns the check off. `GET /settings` and `PATCH /settings` answer `{ "email": { connected, keyLastFour, fromName, fromAddress, segmentId, rules }, "site": { name }, "setup": { completed }, "design": { theme, accent, headings, tagline, showSignup, showTopics, showReadingTime } }`. `PATCH` takes `{ "email": { fromName?, fromAddress?, segmentId? }, "site": { name? }, "setup": { completed? }, "design": { theme?, accent?, headings?, tagline?, showSignup?, showTopics?, showReadingTime? } }`. `theme` is `paper`, `column` or `ledger`. `accent` is `indigo`, `teal`, `red`, `brown` or `ink`. `headings` is `serif` or `sans`. `tagline` is at most 140 characters on one line. `site.name` is 1 to 80 characters. `setup.completed` can only be set to `true`. The key is never returned, only its last 4 characters. `rules` (double opt-in, one-click unsubscribe, stop after a hard bounce) are always `true` and cannot be changed. Writes need `Content-Type: application/json`.
| `POST /exports` | Start an export zip as a background job (planned, not built, see D-095) | Owner |
| `GET /exports/summary` | What a zip would hold (built, see below) | Owner. Never a key |
| `POST /imports/substack/posts` | Bring in one Substack post as a draft (built, see below) | Owner. Never a key |
| `POST /imports/wordpress/posts` | Bring in one WordPress post as a draft (built, see below) | Owner. Never a key |
| `GET /backups` | The nightly backups in storage (built, see below) | Owner. Never a key |
| `GET /backups/{date}` | Download one nightly backup, as `2026-12-23` or `2026-12-23.zip` (built, see below) | Owner. Never a key |
| `GET /exports/site.zip` | Download everything as one zip (built, see below) | Owner. Never a key |

### Public reader routes (no key)

| Method and path | Does |
|---|---|
| `POST /subscribe` | Subscribe form. Turnstile check (when the owner turned it on), a limit for each reader, then a confirm email |
| `GET /confirm/{token}` | Shows a button. It confirms nothing, so a mail scanner that opens the link signs nobody up |
| `POST /confirm/{token}` | Double opt-in confirm. The person becomes `confirmed`. Only now will they become a Resend contact. An optional form field `readingInsights=yes` (the box on the confirm page) saves a "yes" to reading insights (D-092) |
| `GET /preferences`, `POST /preferences` | The reader's email choices. The form takes an address and mails a link (D-093) |
| `GET /preferences/{code}`, `POST /preferences/{code}` | Shows the reading-insights box, and saves the choice. The code is the link from the email |

`POST /subscribe` (at the site root, not under `/api/v1`) takes a form post (`email`) or JSON (`{ "email" }`, with `Accept: application/json` for a JSON answer). It answers `200` with `{ "ok": true }` or a "Check your email" page, and the answer is the same for a new address, one that waits, a confirmed one and one that left, so it does not show who is on the list. A bad address is `400 invalid_input` with `field: "email"`. **Bot check.** When the owner has saved Turnstile keys, a form post with no `cf-turnstile-response` gets a step page that runs the check (only that page loads Turnstile, so reader pages stay free of scripts) and posts again with the token. A JSON call must send `turnstileToken`: without it the answer is `400 bot_check_required`, a failed check is `400 bot_check_failed`, and if Turnstile cannot be reached it is `503 unavailable` (nobody gets in by default). The reader's IP address is never sent to Turnstile. **Limit.** Each reader may post 5 times a minute (the `SUBSCRIBE_LIMITER` binding in the config), counted with a daily hash and never the IP. Over it gets `429 rate_limited` with `Retry-After: 60`. A hidden `website` field that a person leaves empty gets the same `200` and saves nothing (a trap for simple bots). One confirm email goes to a waiting address at most every 10 minutes. The link works for 48 hours and once. A person who unsubscribed, bounced or complained is never added back. If the email cannot be sent it answers `503 unavailable` and the person may try again at once. The confirm link is built from `SITE_URL`, never from the `Host` header. `/confirm/{token}` answers `404` for an unknown or used link and `410` for an expired one.

`POST /preferences` takes a form post (`email`) and always answers the same page ("Check your email"), for an address on the list or not. Only a confirmed reader is mailed. The link holds the reader's ID, the time it stops (60 minutes) and a signature made with the fingerprint key, so nothing is stored. A reader may be mailed at most 3 links an hour (counted from the activity log, `subscriber.preferences_link_sent`, no address). The same limiter as the sign-up form applies for each network. `GET /preferences/{code}` only shows the choice and saves nothing, so a mail scanner changes nothing. `POST /preferences/{code}` with `readingInsights=yes` says yes, and without it says no. An answer that is already the current one is not saved again. A changed or unknown code is `404`, an old one `410`, and a reader who left or never confirmed is `404`. The log records `subscriber.consent_given` or `subscriber.consent_withdrawn` (no address). Every email now has an "Email choices" link to `/preferences` in the footer, and it is not counted as a click.

### Reader site pages (no key, not part of `/api/v1`)

| Path | Gives |
|---|---|
| `/` | The live posts, newest first, 20 a page (`?cursor=`). Plain HTML |
| `/{slug}` | One live post or page as HTML. A draft, a scheduled post, a taken-down post, a deleted post and a slug that never existed all answer the same `404` page |
| `/search?q=` | Search the live posts and pages. Up to 20 results, best match first (a match in the title counts most), each with the title, a short piece of text around the match, and the date. No JavaScript, and the page says `noindex` and is never cached. Only letters and numbers of the query are used (up to 8 words, 100 characters), every word must match, the last word may be the start of a word, and a word matches in other forms ("gardener" finds "gardens"). Nothing about what was searched is stored or logged. A reader may search 20 times a minute (set by the `SEARCH_LIMITER` binding in the config). A search past that gets `429` with `Retry-After: 60` and a short page that says to wait. A search with nothing typed is not counted. A search box on every reader page sends a plain `GET` here |
| `/tag/{slug}` | The live posts with that tag, newest first, 20 a page (`?cursor=`). A renamed tag's old address answers `302` to the new one. A tag that has no live post answers the `404` page, so a tag that only a draft has is never shown |
| `/{slug}.md` | The same post as Markdown (`text/markdown`). `404` in the same cases |
| `/llms.txt` | The site name, its tagline, the 100 newest live posts as links to their `.md` pages, then a list of categories and a list of tags (each as a link to its page) that have a live post |
| `/sitemap.xml` | The home page, every live post (up to 500) with its `lastmod`, and the page of each tag and category that has a live post. Never a draft, a scheduled post or a deleted post |
| `/category/{slug}` | The live posts in that category, newest first, 20 a page (`?cursor=`). A renamed category's old address answers `302` to the new one. A category that has no live post answers the `404` page, so a category that only a draft is in is never shown |
| `/rss.xml` | RSS 2.0 feed of the 20 newest live posts, with the full text as safe HTML in `content:encoded`, and one `category` for the post's category and one for each tag |
| `/robots.txt` | Everyone may read the site. `/admin` and `/api/` are disallowed. Points to the sitemap |

These pages send no JavaScript and a strict Content Security Policy (no scripts, no frames), and a short edge cache: a plain `200` page is kept at the edge for up to 5 minutes (`Cache-Control: public, max-age=0, s-maxage=300`, and an `x-altpress-cache: hit` or `miss` header). Browsers keep nothing. Every page that is not a plain `200` (errors, redirects) says `no-store`. A change shows within about 5 seconds (see D-042). Post pages and the home page carry a canonical link, Open Graph and Twitter card tags, and a link to the feed. A post page is an `article` with its publish time, and the "not found" page is `noindex`. Links in a post may only be `http`, `https`, `mailto`, a path or a place on the page. Addresses that the Worker uses (`admin`, `api`, `auth`, `mcp`, `webhooks`, `rss`, `sitemap`, `robots`, `favicon`, `llms`) are never given to a post as its slug.

### Webhooks in

`POST /webhooks/resend` and `POST /webhooks/payments/{provider}`. The signature is checked before anything is read. The answer is `200` once the event is applied. Not part of `/api/v1` and not for callers.

**`POST /webhooks/resend` (built).** Resend signs each call (Svix: headers `svix-id`, `svix-timestamp`, `svix-signature`; signed text `id.timestamp.body`; a call more than 5 minutes old is refused). Errors: `401 invalid_signature`, `503 not_configured` (no secret saved yet, so Resend tries again later), `413` over 256 KB, `400` if the signed body is not JSON. What it does: `email.bounced` with `bounce.type` `Permanent` marks the reader `bounced`; `email.complained` marks `complained`; `contact.updated` with `unsubscribed: true` marks `unsubscribed`. A soft bounce and every other event change nothing. A reader who left is never added back, and keeps the first reason. The owner creates the webhook in Resend: address `https://<your site>/webhooks/resend`, events `email.bounced`, `email.complained` and `contact.updated`, then pastes its signing secret (`whsec_…`) in settings. `email.delivered`, a hard `email.bounced` and `email.complained` that carry a `broadcast_id` are also counted for the issue that owns that broadcast (D-086): the call's `svix-id` is the row ID, so a call that is sent again is counted once, and a call about an unknown broadcast is ignored. The numbers show in `GET /issues`.

---

## MCP tools in the MVP

Built with `createMcpHandler` from the Agents SDK (stateless, Streamable HTTP) and the MCP SDK v2 (`@modelcontextprotocol/server`). Each tool checks its own scope in our code, through `packages/core`, before it runs. Each tool has an input and an output schema.

**Two ways to sign in. Both end in an agent key with scopes, so a connected app has no power an agent key does not have.**

1. **Agent key:** `Authorization: Bearer ap_…`. No key, a wrong key, a revoked key and an ended key all get the same `401` (`not_signed_in`). The `WWW-Authenticate` header says `Bearer realm="altpress"` and gives `resource_metadata`, the address where an OAuth client finds out how to sign in. Cookies are never used. The `Host` header must match `SITE_URL`.
2. **Connected app (OAuth 2.1), for Claude, ChatGPT and other MCP clients.** The client finds the sign-in through `/.well-known/oauth-protected-resource/mcp` and `/.well-known/oauth-authorization-server`, registers itself at `/oauth/register`, and sends the owner to `/authorize`. Only the signed-in **owner** can say yes. The page shows the app's name, where access goes, and the powers, each with a tick box (PKCE is required). The scopes on offer are `posts:read`, `drafts:write`, `publish:request`, `approvals:read` and `media:write` (the page words it as "See your picture library"). Nothing that sends or deletes is ever offered. The token comes from `/oauth/token` (access token 1 hour, refresh token 30 days). When the owner says yes, AltPress makes an agent key named "<app> (connected app)" with the ticked scopes, and the token points at that key. **Ending the connection means revoking that key in Settings, Agent keys. It stops working at once.** The key's secret is never shown and cannot be used on its own.

| Tool | Does | Scope | Built |
|---|---|---|---|
| `search_posts` | List posts by words in the title or subtitle, and by status | `posts:read` | yes |
| `get_post` | One post as Markdown and as Tiptap JSON | `posts:read` | yes |
| `create_draft` | New draft from `text` (plain paragraphs) or `content` (Tiptap JSON). Accepts `idempotencyKey`, `tags` (up to 5 names, new names make tags) `categoryId` (an existing category, or `null`) and `coverMediaId` (a picture id from `list_media`, or `null`), as `POST /posts` does | `drafts:write` | yes |
| `update_draft` | Edit a draft this key made: title, subtitle, text, `tags` (up to 5 names, the full list), `categoryId` (an existing category, or `null`) and `coverMediaId` (a picture id from `list_media`, or `null` to take the cover off). There is no author input: a key can never set the author. Refuses live posts and drafts a person made | `drafts:write` | yes |
| `request_publish` | Ask to publish a draft, now or at `scheduledAt`. Answers `waiting_for_owner` | `publish:request` | yes |
| `list_approvals` | State of this key's own approval requests | `approvals:read` | yes |
| `list_tags` | All tags by name, with the id, address and number of live posts | `posts:read` | yes |
| `list_categories` | All categories by name, with the id, address and number of live posts | `posts:read` | yes |
| `list_media` | The uploaded pictures, newest first (`limit` 1 to 100, `cursor`): `{ pictures: [{ id, url, filename, contentType, size, width, height }], nextCursor }`. There is no upload tool | `media:write` | yes |
| `list_subscribers_count` | Counts by status and topic | `subscribers:count` | no (no subscriber data yet) |
| `get_stats` | Post, issue or list stats | `stats:read` | no (no analytics data yet) |
| `request_send` | Ask to email a live post to the confirmed readers, now or at `scheduledAt` (`postId`, `scheduledAt`?, `topicId`?: needed only when the site has several topics). Answers `waiting_for_owner` with `approvalId` and `scheduledFor`. Nothing is queued until a person approves. A post is emailed once. A connected app (OAuth) is never offered this scope, so only an agent key can ask | `send:request` | yes |

`text` is plain text: a blank line starts a new paragraph, and the words are stored as text, never as HTML. Markdown is not parsed. Send `text` or `content`, not both. A tool that fails answers with `isError: true` and a line that says what went wrong and the error code, for example `You do not have permission to do this. [not_allowed]`.

Every post in a tool answer (`search_posts`, `get_post`, `create_draft`, `update_draft`) now also has `tags` (`[{ id, name, slug }]`) `category` (`{ id, name, slug }` or `null`) and `cover` (`{ id, url, width, height }` or `null`). New tags are made by naming them in `create_draft` or `update_draft`, the same as the API. A category must already exist: there is no tool to make, rename or delete a tag or a category, and a key cannot do those through the API either. No tool publishes, sends or deletes. `request_publish` and `request_send` only make an approval request. A tool's name, input fields and output fields follow the same contract rule as the API: add, never remove or rename.

---|---|---|
| `search_posts` | Search posts by text, tag or status | `posts:read` |
| `get_post` | One post as Markdown and JSON | `posts:read` |
| `create_draft` | New draft from Markdown or Tiptap JSON | `drafts:write` |
| `update_draft` | Edit a draft. Refuses live posts | `drafts:write` |
| `list_subscribers_count` | Counts by status and topic | `subscribers:count` |
| `get_stats` | Post, issue or list stats | `stats:read` |
| `request_publish` | Ask to publish a draft. Answers "waiting for the owner" | `publish:request` |
| `request_send` | Ask to send an issue. Answers "waiting for the owner" | `send:request` |
| `list_approvals` | State of this client's approval requests | `approvals:read` |

A tool's name, input fields and output fields follow the same contract rule as the API: add, never remove or rename.

---

## Machine-readable site

Not part of the API, but agents use it:

- `/{slug}.md`: each published post as clean Markdown.
- `/llms.txt`: the list of published posts.
- `/api/v1/openapi.json` and `/api/docs`: the full API description.

---

## After the MVP

Outgoing webhooks ("new subscriber", "post published") signed the same way Resend signs ours. Paid subscription routes. Site search. Each one is added here before it is built.
