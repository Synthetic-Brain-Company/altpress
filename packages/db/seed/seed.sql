-- Sample data for local development. Made-up people only, at example.com and example.org.
-- Never put a real person, email or post here (CLAUDE.md > Hard rules 6).
-- Safe to run more than once. Run it with `pnpm db:seed`.
INSERT OR IGNORE INTO user (id, name, email, email_verified, role, created_at, updated_at) VALUES
  ('usr_000000000000000000000001', 'Example Owner', 'owner@example.com', 1, 'owner', 1700000000000, 1700000000000),
  ('usr_000000000000000000000002', 'Example Editor', 'editor@example.com', 1, 'editor', 1700000000000, 1700000000000),
  ('usr_000000000000000000000003', 'Example Author', 'author@example.org', 1, 'author', 1700000000000, 1700000000000),
  ('usr_000000000000000000000004', 'Example Reader', 'reader@example.org', 1, 'reader', 1700000000000, 1700000000000);
--> statement-breakpoint
INSERT OR IGNORE INTO settings (key, value, updated_at) VALUES
  ('site.name', '"Example Press"', 1700000000000),
  ('site.tagline', '"A made-up site for local development"', 1700000000000),
  ('site.language', '"en"', 1700000000000);
--> statement-breakpoint
INSERT OR IGNORE INTO activity_entries (id, at, actor_type, actor_id, action, target_type, target_id, details) VALUES
  ('act_000000000000000000000001', 1700000000000, 'system', NULL, 'seed.loaded', NULL, NULL, '{}');
