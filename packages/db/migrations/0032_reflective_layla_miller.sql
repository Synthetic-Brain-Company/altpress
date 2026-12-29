CREATE TABLE `newsletter_drafts` (
	`id` text PRIMARY KEY NOT NULL,
	`post_id` text NOT NULL,
	`run_id` text NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`subjects_json` text NOT NULL,
	`previews_json` text NOT NULL,
	`source_post_ids_json` text NOT NULL,
	`created_by_id` text NOT NULL,
	`idempotency_key` text,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `newsletter_drafts_post_id_unique` ON `newsletter_drafts` (`post_id`);--> statement-breakpoint
CREATE INDEX `newsletter_drafts_created_at_idx` ON `newsletter_drafts` (`created_at`,`id`);--> statement-breakpoint
CREATE UNIQUE INDEX `newsletter_drafts_idempotency_idx` ON `newsletter_drafts` (`created_by_id`,`idempotency_key`);--> statement-breakpoint
ALTER TABLE `posts` ADD `made_by_agent` text DEFAULT '' NOT NULL;