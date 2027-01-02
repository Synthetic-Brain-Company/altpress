import { env } from "cloudflare:test";

// The migration SQL, read as text. Statements are split the way drizzle-kit writes them.
const migrationFiles = import.meta.glob("../../../packages/db/migrations/*.sql", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

// Tables that point at `user` go first.
const OUR_TABLES = [
  "passkey",
  "account",
  "session",
  "verification",
  "settings",
  "secrets",
  "agent_keys",
  "agent_runs",
  "research_packs",
  "newsletter_drafts",
  "post_search",
  "post_tags",
  "post_redirects",
  "categories",
  "term_redirects",
  "tags",
  "posts",
  "media",
  "approval_requests",
  "activity_entries",
  "subscribers",
  "consents",
  "email_links",
  "erased_emails",
  "issue_mail_events",
  "issues",
  "topics",
  "site_views",
  "user",
];

/** The test database is not reset between tests, so clear our tables and run every migration again. */
export async function resetDatabase() {
  for (const table of OUR_TABLES) await env.DB.prepare(`DROP TABLE IF EXISTS "${table}"`).run();
  for (const path of Object.keys(migrationFiles).sort()) {
    for (const statement of (migrationFiles[path] as string).split("--> statement-breakpoint")) {
      if (statement.trim()) await env.DB.prepare(statement).run();
    }
  }
}
