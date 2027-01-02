import { generateId } from "@altpress/ids";
import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

// Times are stored as milliseconds since 1970 and read back as Date objects.
const createdAt = () =>
  integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date());
const updatedAt = () =>
  integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date())
    .$onUpdate(() => new Date());

// ---------------------------------------------------------------------------
// Sign-in tables. They keep Better Auth's singular names (CLAUDE.md > Conventions).
// There is no IP address or device column on purpose (CLAUDE.md > Hard rules 4).
// ---------------------------------------------------------------------------

export const USER_ROLES = ["owner", "editor", "author", "reader"] as const;
export type UserRole = (typeof USER_ROLES)[number];

/** A staff member or a reader. */
export const user = sqliteTable(
  "user",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => generateId("usr")),
    name: text("name").notNull(),
    email: text("email").notNull().unique(),
    emailVerified: integer("email_verified", { mode: "boolean" }).notNull().default(false),
    image: text("image"),
    role: text("role", { enum: USER_ROLES }).notNull().default("reader"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    check("user_role_check", sql`${table.role} in ('owner', 'editor', 'author', 'reader')`),
  ],
);

export const session = sqliteTable(
  "session",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => generateId("ses")),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    token: text("token").notNull().unique(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    /**
     * Better Auth refuses to start without these two columns. We never fill them.
     * Database triggers (migration 0003) refuse any value, so an IP address or a device
     * description can never be saved here, even by a bug. See D-022.
     */
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [index("session_user_id_idx").on(table.userId)],
);

/** A way a user signs in: a sign-in provider link such as Google. */
export const account = sqliteTable(
  "account",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => generateId("acc")),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: integer("access_token_expires_at", { mode: "timestamp_ms" }),
    refreshTokenExpiresAt: integer("refresh_token_expires_at", { mode: "timestamp_ms" }),
    scope: text("scope"),
    password: text("password"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [index("account_user_id_idx").on(table.userId)],
);

/** A magic link waiting to be used. Expires after 15 minutes and works once. */
export const verification = sqliteTable(
  "verification",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => generateId("ver")),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [index("verification_identifier_idx").on(table.identifier)],
);

/** A passkey (Face ID, fingerprint or security key) that a person added for sign-in. Made by the Better Auth passkey plugin. */
export const passkey = sqliteTable(
  "passkey",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => generateId("pky")),
    name: text("name"),
    publicKey: text("public_key").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    credentialID: text("credential_id").notNull(),
    counter: integer("counter").notNull(),
    deviceType: text("device_type").notNull(),
    backedUp: integer("backed_up", { mode: "boolean" }).notNull(),
    transports: text("transports"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }),
    aaguid: text("aaguid"),
  },
  (table) => [
    index("passkey_user_id_idx").on(table.userId),
    uniqueIndex("passkey_credential_id_idx").on(table.credentialID),
  ],
);

// ---------------------------------------------------------------------------
// Our own tables. Plural, snake_case.
// ---------------------------------------------------------------------------

/** Site settings, one row per setting. The value is JSON text. Zod checks it in packages/core. */
export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: updatedAt(),
});

/**
 * A picture that was uploaded. The file itself is in R2 under `media/{id}`. The row says what the
 * file is and who added it. `contentType` comes from the file's own bytes, never from the upload's
 * headers. Posts point at a picture by its ID (`/media/{id}`), so a picture can be found again.
 */
export const media = sqliteTable(
  "media",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => generateId("med")),
    /** The name the file had, for the writer's eyes only. Never used as a path. */
    filename: text("filename").notNull(),
    contentType: text("content_type").notNull(),
    byteSize: integer("byte_size").notNull(),
    width: integer("width").notNull(),
    height: integer("height").notNull(),
    createdByType: text("created_by_type", { enum: ["user", "agent_key"] }).notNull(),
    createdById: text("created_by_id").notNull(),
    /** True for a picture that setup installed with the sample posts (D-151). Never guessed from the name. */
    isSample: integer("is_sample", { mode: "boolean" }).notNull().default(false),
    createdAt: createdAt(),
  },
  (table) => [
    check("media_created_by_type_check", sql`${table.createdByType} in ('user', 'agent_key')`),
    index("media_created_idx").on(table.createdAt, table.id),
  ],
);

export const ACTOR_TYPES = ["user", "agent_key", "system"] as const;
export type ActorType = (typeof ACTOR_TYPES)[number];

/**
 * Who did what. Every action by a person, an agent or a key is written here.
 * Never put an email, a link, a token, a key or an IP address in `details`.
 */
export const activityEntries = sqliteTable(
  "activity_entries",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => generateId("act")),
    at: integer("at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
    actorType: text("actor_type", { enum: ACTOR_TYPES }).notNull(),
    /** A user ID or an agent key ID. Empty for the system. */
    actorId: text("actor_id"),
    /** A stable dotted name such as "post.created". */
    action: text("action").notNull(),
    targetType: text("target_type"),
    targetId: text("target_id"),
    details: text("details").notNull().default("{}"),
  },
  (table) => [
    check("activity_actor_type_check", sql`${table.actorType} in ('user', 'agent_key', 'system')`),
    // The list screen reads newest first, a page at a time. `id` breaks ties for cursor paging.
    index("activity_entries_at_idx").on(table.at, table.id),
    index("activity_entries_actor_idx").on(table.actorId, table.at),
  ],
);

/**
 * Encrypted secrets, one row per name, for example `resend.apiKey`.
 * `ciphertext` is AES-256-GCM through packages/crypto. The table, the column and the row ID are
 * bound to the value. `lastFour` is the only part the dashboard may show.
 */
export const secrets = sqliteTable("secrets", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => generateId("sec")),
  name: text("name").notNull().unique(),
  keyVersion: integer("key_version").notNull(),
  iv: text("iv").notNull(),
  ciphertext: text("ciphertext").notNull(),
  lastFour: text("last_four").notNull().default(""),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/**
 * Agent keys. The secret (`ap_…`) is shown once and never stored. Only its SHA-256 hash is kept,
 * plus the last 4 characters for the dashboard. A key gets scopes, never a role.
 */
export const agentKeys = sqliteTable(
  "agent_keys",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => generateId("key")),
    name: text("name").notNull(),
    keyHash: text("key_hash").notNull().unique(),
    lastFour: text("last_four").notNull(),
    /** A JSON list of scope names. Zod and packages/core check it. */
    scopes: text("scopes").notNull(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }),
    lastUsedAt: integer("last_used_at", { mode: "timestamp_ms" }),
    revokedAt: integer("revoked_at", { mode: "timestamp_ms" }),
    /** The owner who made the key. */
    createdBy: text("created_by").notNull(),
    createdAt: createdAt(),
  },
  (table) => [index("agent_keys_created_at_idx").on(table.createdAt, table.id)],
);

export const POST_KINDS = ["post", "page"] as const;
export const POST_STATUSES = ["draft", "scheduled", "published"] as const;
export type PostStatus = (typeof POST_STATUSES)[number];
/** Where a post goes: nowhere yet, the site, an email, or both. */
export const POST_DELIVERIES = ["none", "web", "email", "both"] as const;

/**
 * Posts and pages. The text is Tiptap JSON, never HTML. Only a draft can be made without
 * approval. Publishing and scheduling come later, through the approval gate in packages/core.
 */
export const posts = sqliteTable(
  "posts",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => generateId("pst")),
    kind: text("kind", { enum: POST_KINDS }).notNull().default("post"),
    title: text("title").notNull(),
    subtitle: text("subtitle").notNull().default(""),
    slug: text("slug").notNull().unique(),
    /** Tiptap JSON as text. */
    content: text("content").notNull(),
    status: text("status", { enum: POST_STATUSES }).notNull().default("draft"),
    delivery: text("delivery", { enum: POST_DELIVERIES }).notNull().default("none"),
    /** `user` or `agent_key`, so the list can say "Agent draft". */
    createdByType: text("created_by_type", { enum: ["user", "agent_key"] }).notNull(),
    /** A user ID or an agent key ID. */
    createdById: text("created_by_id").notNull(),
    /** The Idempotency-Key the draft was made with, so a retry does not make a second one. */
    idempotencyKey: text("idempotency_key"),
    scheduledAt: integer("scheduled_at", { mode: "timestamp_ms" }),
    publishedAt: integer("published_at", { mode: "timestamp_ms" }),
    /** The date an imported post had on its old site. Publishing uses it as `publishedAt` (never a time in the future). Empty for every other post. */
    originalPublishedAt: integer("original_published_at", { mode: "timestamp_ms" }),
    /** What search engines and link previews show as the title. Empty uses the post title. */
    seoTitle: text("seo_title").notNull().default(""),
    /** What search engines and link previews show as the description. Empty uses the start of the text. */
    seoDescription: text("seo_description").notNull().default(""),
    /** The subject line of the email for this post. Empty uses the post title. */
    emailSubject: text("email_subject").notNull().default(""),
    /** The short line that inboxes show next to the subject. Empty uses the start of the post. */
    emailPreview: text("email_preview").notNull().default(""),
    /** The cover picture: a `media` ID. Empty when the post has none. packages/core checks that it exists. */
    coverMediaId: text("cover_media_id"),
    /** The agent that wrote this draft (`newsletter`), or empty for a draft a person or a key made. The list says "Agent draft". */
    madeByAgent: text("made_by_agent").notNull().default(""),
    /** The staff member shown as the author on the reader site. Empty shows no name. packages/core checks the person. */
    authorId: text("author_id"),
    /** The post's one category: a `categories` ID. Empty means none. packages/core checks that it exists. */
    categoryId: text("category_id"),
    /** True for a sample post or page that setup installed (D-151). Never guessed from the title. Editing keeps it true. */
    isSample: integer("is_sample", { mode: "boolean" }).notNull().default(false),
    /** A deleted post stays 30 days in the trash. */
    deletedAt: integer("deleted_at", { mode: "timestamp_ms" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    check("posts_kind_check", sql`${table.kind} in ('post', 'page')`),
    check("posts_status_check", sql`${table.status} in ('draft', 'scheduled', 'published')`),
    check("posts_delivery_check", sql`${table.delivery} in ('none', 'web', 'email', 'both')`),
    check("posts_created_by_type_check", sql`${table.createdByType} in ('user', 'agent_key')`),
    // The list reads newest edit first, a page at a time. `id` breaks ties for cursor paging.
    index("posts_updated_at_idx").on(table.updatedAt, table.id),
    index("posts_status_updated_at_idx").on(table.status, table.updatedAt, table.id),
    index("posts_created_by_idx").on(table.createdById, table.updatedAt),
    // The reader site lists live posts, newest first.
    index("posts_status_published_at_idx").on(table.status, table.publishedAt, table.id),
    uniqueIndex("posts_idempotency_idx").on(table.createdById, table.idempotencyKey),
  ],
);

/** A category. A post has at most one. The slug is what the address uses (`/category/{slug}`). */
export const categories = sqliteTable("categories", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => generateId("cat")),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  createdAt: createdAt(),
});

/**
 * Where an old tag or category address goes after a rename, so links keep working. `termId` is the
 * tag or category now, so a second rename never leaves a chain. A row is used only when no tag or
 * category has `oldSlug` today.
 */
export const termRedirects = sqliteTable(
  "term_redirects",
  {
    kind: text("kind", { enum: ["tag", "category"] }).notNull(),
    oldSlug: text("old_slug").notNull(),
    termId: text("term_id").notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    primaryKey({ columns: [table.kind, table.oldSlug] }),
    index("term_redirects_term_idx").on(table.termId),
    check("term_redirects_kind_check", sql`${table.kind} in ('tag', 'category')`),
  ],
);

/** A tag. The slug is the lower-case form of the name and is what the address uses (`/tag/{slug}`). */
export const tags = sqliteTable("tags", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => generateId("tag")),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  createdAt: createdAt(),
});

/** Which tags a post has, in the order the writer gave them. A post has at most 5 (packages/core). */
export const postTags = sqliteTable(
  "post_tags",
  {
    postId: text("post_id")
      .notNull()
      .references(() => posts.id, { onDelete: "cascade" }),
    tagId: text("tag_id")
      .notNull()
      .references(() => tags.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.postId, table.tagId] }),
    // "Which posts have this tag" for the tag filter and the tag pages.
    index("post_tags_tag_idx").on(table.tagId, table.postId),
  ],
);

/**
 * An old address that now goes to a post, so links and search results from a site the writer moved
 * from keep working (a Substack `/p/my-post`). `oldPath` is the path only, no domain, query or
 * trailing slash. It is used only when nothing on this site answers at that path, and only while
 * the post is live. It follows the post, so a changed slug never makes a chain.
 */
export const postRedirects = sqliteTable(
  "post_redirects",
  {
    oldPath: text("old_path").primaryKey(),
    postId: text("post_id")
      .notNull()
      .references(() => posts.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (table) => [index("post_redirects_post_idx").on(table.postId)],
);

export const APPROVAL_STATUSES = ["waiting", "approved", "rejected"] as const;
export type ApprovalStatus = (typeof APPROVAL_STATUSES)[number];

/**
 * Things a key or an agent asked to do that only a person may allow. Publishing, sending and the
 * other gated actions (CLAUDE.md > Hard rules 2) make a row here instead of running.
 * `preview` is untrusted text from the requester. The dashboard shows it as plain text, never as HTML.
 */
export const approvalRequests = sqliteTable(
  "approval_requests",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => generateId("apr")),
    /** The gated action, such as `posts.publish`. */
    kind: text("kind").notNull(),
    status: text("status", { enum: APPROVAL_STATUSES }).notNull().default("waiting"),
    targetType: text("target_type").notNull(),
    targetId: text("target_id").notNull(),
    title: text("title").notNull(),
    /** One sentence for the person: what happens if they approve. */
    willHappen: text("will_happen").notNull(),
    preview: text("preview").notNull().default(""),
    requestedByType: text("requested_by_type", { enum: ["user", "agent_key"] }).notNull(),
    requestedById: text("requested_by_id").notNull(),
    /** For a request to publish: the time the post should go live. Empty means "now". */
    scheduledFor: integer("scheduled_for", { mode: "timestamp_ms" }),
    /** For a request to email a post: the topic it goes to (`topics.id`). */
    topicId: text("topic_id"),
    /** The person who approved or rejected. */
    decidedBy: text("decided_by"),
    decidedAt: integer("decided_at", { mode: "timestamp_ms" }),
    /** A request nobody decides in 7 days runs out. */
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    check("approval_status_check", sql`${table.status} in ('waiting', 'approved', 'rejected')`),
    check(
      "approval_requested_by_type_check",
      sql`${table.requestedByType} in ('user', 'agent_key')`,
    ),
    // The queue reads newest first, a page at a time. `id` breaks ties for cursor paging.
    index("approval_requests_status_created_idx").on(table.status, table.createdAt, table.id),
    index("approval_requests_requester_idx").on(table.requestedById, table.createdAt),
  ],
);

export const SUBSCRIBER_STATUSES = [
  "pending",
  "confirmed",
  "unsubscribed",
  "bounced",
  "complained",
] as const;
export type SubscriberStatus = (typeof SUBSCRIBER_STATUSES)[number];

/**
 * A reader who asked for the newsletter. D1 is the master list (the export has every row). A person
 * is `pending` until they click the link in the confirm email (double opt-in). Only a `confirmed`
 * person is ever sent anything. `unsubscribed`, `bounced` and `complained` are final: nothing in the
 * code adds them back. The link token is stored only as a SHA-256 hash and is cleared on confirm.
 * There is no IP address column on purpose (CLAUDE.md > Hard rules 4).
 */
export const subscribers = sqliteTable(
  "subscribers",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => generateId("sub")),
    email: text("email").notNull().unique(),
    status: text("status", { enum: SUBSCRIBER_STATUSES }).notNull().default("pending"),
    /** Where the form was: "site" for now. */
    source: text("source").notNull().default("site"),
    tokenHash: text("token_hash"),
    tokenExpiresAt: integer("token_expires_at", { mode: "timestamp_ms" }),
    /** When the last confirm email was asked for, to stop a person being sent many. */
    requestedAt: integer("requested_at", { mode: "timestamp_ms" }).notNull(),
    confirmedAt: integer("confirmed_at", { mode: "timestamp_ms" }),
    /** When the Resend contact was made. Empty until then, so the clock can try again. */
    resendSyncedAt: integer("resend_synced_at", { mode: "timestamp_ms" }),
    /** When the one reminder for an imported person was sent (D-107). Empty until then. */
    remindedAt: integer("reminded_at", { mode: "timestamp_ms" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    check(
      "subscribers_status_check",
      sql`${table.status} in ('pending', 'confirmed', 'unsubscribed', 'bounced', 'complained')`,
    ),
    index("subscribers_token_idx").on(table.tokenHash),
    index("subscribers_status_idx").on(table.status, table.createdAt),
  ],
);

/**
 * One answer to the "reading insights" question (docs/ANALYTICS.md > Privacy and consent, level 2),
 * kept with the time and the wording version so the writer can show later what the reader agreed
 * to (D-092). The newest row of a reader is the answer that counts. Rows are only added: a
 * withdrawal is a new row with `given` false. There is no address, no IP and no browser here.
 */
export const consents = sqliteTable(
  "consents",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => generateId("cns")),
    subscriberId: text("subscriber_id").notNull(),
    level: integer("level").notNull(),
    given: integer("given", { mode: "boolean" }).notNull(),
    /** Which text the reader saw, like `reading-insights-1`. The text itself lives in `packages/core`. */
    wording: text("wording").notNull(),
    /** Where it was answered: `confirm_page` for now. */
    source: text("source").notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    check("consents_level_check", sql`${table.level} = 2`),
    index("consents_subscriber_idx").on(table.subscriberId, table.createdAt),
  ],
);

/**
 * An address that the owner erased (D-094). It is a one-way fingerprint (HMAC with the fingerprint
 * key), never the address. A later import or any other way to add people without their own click
 * must skip these. A person can still sign up again with the form: that is their own choice.
 */
export const erasedEmails = sqliteTable("erased_emails", {
  fingerprint: text("fingerprint").primaryKey(),
  erasedAt: integer("erased_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

/**
 * One visit to one reader page, counted without cookies (docs/ANALYTICS.md, D-171). There is no
 * address and no browser name here on purpose (CLAUDE.md > Hard rules 4): `visitor` is a one-way hash
 * of the address and the browser that changes every day, so a person cannot be followed from one day
 * to the next. Raw events have no prefixed ID (CLAUDE.md > Conventions): `id` is a random name the
 * page script makes for the visit, so later pings can find the row. Rows are removed after 90 days.
 */
export const siteViews = sqliteTable(
  "site_views",
  {
    id: text("id").primaryKey(),
    at: integer("at", { mode: "timestamp_ms" }).notNull(),
    /** The day of `at` in UTC, like "2027-01-02". */
    day: text("day").notNull(),
    path: text("path").notNull(),
    /** The host the visitor came from, or null for "direct". */
    referrer: text("referrer"),
    /** A two letter country, or null when it is not known. */
    country: text("country"),
    device: text("device", { enum: ["mobile", "tablet", "desktop"] }).notNull(),
    visitor: text("visitor").notNull(),
    /** Seconds the reader was active on the page. Only grows. */
    seconds: integer("seconds").notNull().default(0),
    /** How far down the page the reader got, 0 to 100. Only grows. */
    depth: integer("depth").notNull().default(0),
  },
  (table) => [
    index("site_views_day_idx").on(table.day),
    index("site_views_visitor_day_idx").on(table.visitor, table.day),
  ],
);

export const TOPIC_DEFAULTS = ["opt_in", "opt_out"] as const;
export type TopicDefault = (typeof TOPIC_DEFAULTS)[number];

/**
 * A kind of email readers can choose to get, for example "Weekly newsletter". It mirrors a topic in
 * the owner's Resend account. The Resend topic ID is a Resend ID, so it is stored encrypted (table +
 * column + row ID as additional data). `default_subscription` cannot change after the topic is made
 * in Resend, so it cannot change here either.
 */
export const topics = sqliteTable(
  "topics",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => generateId("top")),
    name: text("name").notNull(),
    /** The name in lower case, so two names that differ only by case cannot both be saved. */
    nameKey: text("name_key").notNull().unique(),
    description: text("description").notNull().default(""),
    defaultSubscription: text("default_subscription", { enum: TOPIC_DEFAULTS }).notNull(),
    resendKeyVersion: integer("resend_key_version").notNull(),
    resendIv: text("resend_iv").notNull(),
    resendCiphertext: text("resend_ciphertext").notNull(),
    createdById: text("created_by_id").notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    check(
      "topics_default_subscription_check",
      sql`${table.defaultSubscription} in ('opt_in', 'opt_out')`,
    ),
    // The list reads oldest first, a page at a time.
    index("topics_created_at_idx").on(table.createdAt, table.id),
  ],
);

export const ISSUE_STATUSES = ["queued", "sending", "sent", "failed"] as const;
export type IssueStatus = (typeof ISSUE_STATUSES)[number];

/**
 * One newsletter send of one post. A post is emailed at most once, so `post_id` is unique: a second
 * ask finds the first row (the exactly-once rule, docs/ARCHITECTURE.md). `queued` means a person
 * (or an approval) said yes and the send has not started. `scheduled_for` is empty for "now".
 */
export const issues = sqliteTable(
  "issues",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => generateId("iss")),
    postId: text("post_id").notNull().unique(),
    /** The topic this issue goes to (`topics.id`). Empty for an issue made before topics existed. */
    topicId: text("topic_id"),
    status: text("status", { enum: ISSUE_STATUSES }).notNull().default("queued"),
    scheduledFor: integer("scheduled_for", { mode: "timestamp_ms" }),
    /** The person or key that asked. If a key asked, `approval_id` names the request a person approved. */
    requestedByType: text("requested_by_type", { enum: ["user", "agent_key"] }).notNull(),
    requestedById: text("requested_by_id").notNull(),
    approvalId: text("approval_id"),
    /** The Idempotency-Key the ask was made with, so a retry gets the same issue. */
    idempotencyKey: text("idempotency_key"),
    /** The Resend broadcast ID, encrypted (table + column + row ID as additional data). Empty until it is made. */
    broadcastKeyVersion: integer("broadcast_key_version"),
    broadcastIv: text("broadcast_iv"),
    broadcastCiphertext: text("broadcast_ciphertext"),
    /**
     * A keyed fingerprint (HMAC) of the broadcast ID, so a Resend webhook call can find its issue
     * without the plain ID being stored. Empty for an issue made before this column existed.
     */
    broadcastFingerprint: text("broadcast_fingerprint"),
    /** When the send was handed to Resend, and to how many confirmed readers at that time. */
    sentAt: integer("sent_at", { mode: "timestamp_ms" }),
    recipientCount: integer("recipient_count"),
    /** A short plain sentence for the writer when the send failed. Never holds a key or an address. */
    failure: text("failure").notNull().default(""),
    /**
     * Which try this is. A person's "try again" or "send again" adds one, so a run that belongs to
     * an earlier try can tell it is old and stops. The first try is 0.
     */
    attempt: integer("attempt").notNull().default(0),
    /**
     * Set when a person cancelled the send. The status is then `failed` (the check above has no
     * room for another word), and the API says `cancelled`.
     */
    cancelledAt: integer("cancelled_at", { mode: "timestamp_ms" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    check("issues_status_check", sql`${table.status} in ('queued', 'sending', 'sent', 'failed')`),
    check("issues_requested_by_type_check", sql`${table.requestedByType} in ('user', 'agent_key')`),
    // The list reads newest first, a page at a time. `id` breaks ties for cursor paging.
    index("issues_created_at_idx").on(table.createdAt, table.id),
    uniqueIndex("issues_idempotency_idx").on(table.requestedById, table.idempotencyKey),
    index("issues_broadcast_fingerprint_idx").on(table.broadcastFingerprint),
  ],
);

export const MAIL_EVENT_KINDS = ["delivered", "bounced", "complained"] as const;
export type MailEventKind = (typeof MAIL_EVENT_KINDS)[number];

/**
 * One delivery fact from Resend about one email of an issue (D-086). The ID is the `svix-id` of
 * the webhook call, so a call that Resend sends again is counted once. It is not an entity ID:
 * it holds no address and no Resend ID.
 */
export const issueMailEvents = sqliteTable(
  "issue_mail_events",
  {
    id: text("id").primaryKey(),
    issueId: text("issue_id").notNull(),
    kind: text("kind", { enum: MAIL_EVENT_KINDS }).notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    check(
      "issue_mail_events_kind_check",
      sql`${table.kind} in ('delivered', 'bounced', 'complained')`,
    ),
    index("issue_mail_events_issue_idx").on(table.issueId, table.kind),
  ],
);

/**
 * One link of one sent email (D-091). The email holds our own address for it, `/e/c/{issue}/{n}`,
 * and a click is counted here before the reader goes on to `url`. Only the totals are kept: no
 * reader, no address, no time of each click. `url` is always a web address from the post, so the
 * redirect can never send a reader anywhere the writer did not link.
 */
export const emailLinks = sqliteTable(
  "email_links",
  {
    issueId: text("issue_id").notNull(),
    position: integer("position").notNull(),
    url: text("url").notNull(),
    clicks: integer("clicks").notNull().default(0),
    filteredClicks: integer("filtered_clicks").notNull().default(0),
  },
  (table) => [primaryKey({ columns: [table.issueId, table.position] })],
);

export const AGENT_NAMES = ["research", "newsletter"] as const;
export const AGENT_RUN_STATUSES = ["running", "done", "failed"] as const;

/**
 * One run of a helper agent (D-111). A row is made when the run starts and closed when it ends. The
 * month's cost of an agent is the sum of `cost_micros` (millionths of a US dollar) of its runs, and
 * the agent stops at its monthly cap. The row holds no prompt and no answer: only who, which model,
 * how many tokens and what it cost. The text of a run belongs to what the run makes (a draft).
 */
export const agentRuns = sqliteTable(
  "agent_runs",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => generateId("run")),
    agent: text("agent", { enum: AGENT_NAMES }).notNull(),
    status: text("status", { enum: AGENT_RUN_STATUSES }).notNull().default("running"),
    model: text("model").notNull(),
    startedByType: text("started_by_type", { enum: ["user", "agent_key"] }).notNull(),
    startedById: text("started_by_id").notNull(),
    tokensIn: integer("tokens_in").notNull().default(0),
    tokensOut: integer("tokens_out").notNull().default(0),
    costMicros: integer("cost_micros").notNull().default(0),
    /** A stable error code when the run failed. Never the text of an error from the model. */
    errorCode: text("error_code"),
    createdAt: createdAt(),
    endedAt: integer("ended_at", { mode: "timestamp_ms" }),
  },
  (table) => [
    check("agent_runs_status_check", sql`${table.status} in ('running', 'done', 'failed')`),
    // The month's cost of one agent: a range on the time, for one agent.
    index("agent_runs_agent_created_idx").on(table.agent, table.createdAt),
  ],
);

/**
 * A research pack made by the Research agent (D-113). The question, a short summary, the facts (each
 * with the numbers of its sources), the claims the agent could not confirm, and the sources it read
 * (address, title, date). The lists are JSON text. A pack holds no page text and no prompt. A fact
 * with no source is never saved as a fact: it goes to the claims that could not be confirmed.
 */
export const researchPacks = sqliteTable(
  "research_packs",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => generateId("rpk")),
    /** The run that made it (`run_…`), so its cost can be traced. */
    runId: text("run_id").notNull(),
    question: text("question").notNull(),
    summary: text("summary").notNull(),
    factsJson: text("facts_json").notNull(),
    unconfirmedJson: text("unconfirmed_json").notNull(),
    sourcesJson: text("sources_json").notNull(),
    createdById: text("created_by_id").notNull(),
    /** The Idempotency-Key the run was asked with, so a retry gets the same pack and costs nothing. */
    idempotencyKey: text("idempotency_key"),
    /** Set when the pack is in the trash. The clock removes it for good after 30 days (D-122). */
    deletedAt: integer("deleted_at", { mode: "timestamp_ms" }),
    createdAt: createdAt(),
  },
  (table) => [
    // The list reads newest first, a page at a time. `id` breaks ties for cursor paging.
    index("research_packs_created_at_idx").on(table.createdAt, table.id),
    // The trash reads the most recently deleted first. It also finds packs that are due to go.
    index("research_packs_deleted_at_idx").on(table.deletedAt, table.id),
    uniqueIndex("research_packs_idempotency_idx").on(table.createdById, table.idempotencyKey),
  ],
);

/**
 * A draft that the Newsletter writing agent made, with the lines it suggests. The draft itself is a
 * post (`post_id`). The subject lines and preview texts have no field on a post, so they are kept
 * here for the writer to read and copy. The page text of the posts it read is never kept.
 */
export const newsletterDrafts = sqliteTable(
  "newsletter_drafts",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => generateId("ndr")),
    postId: text("post_id").notNull().unique(),
    /** The run that made it (`run_…`), so its cost can be traced. */
    runId: text("run_id").notNull(),
    /** What the writer asked for, up to 500 characters. */
    note: text("note").notNull().default(""),
    /** JSON list of the 5 subject lines. */
    subjectsJson: text("subjects_json").notNull(),
    /** JSON list of the 3 preview texts. */
    previewsJson: text("previews_json").notNull(),
    /** JSON list of the post IDs it read. */
    sourcePostIdsJson: text("source_post_ids_json").notNull(),
    /** The research pack (`rpk_…`) it also read. Empty when none. The pack may be deleted later. */
    researchPackId: text("research_pack_id").notNull().default(""),
    createdById: text("created_by_id").notNull(),
    /** The Idempotency-Key the run was asked with, so a retry gets the same draft and costs nothing. */
    idempotencyKey: text("idempotency_key"),
    createdAt: createdAt(),
  },
  (table) => [
    // The list reads newest first, a page at a time. `id` breaks ties for cursor paging.
    index("newsletter_drafts_created_at_idx").on(table.createdAt, table.id),
    uniqueIndex("newsletter_drafts_idempotency_idx").on(table.createdById, table.idempotencyKey),
  ],
);
