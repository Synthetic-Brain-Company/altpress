import { generateId } from "@altpress/ids";
import { sql } from "drizzle-orm";
import { check, index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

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
