CREATE TABLE `research_packs` (
	`id` text PRIMARY KEY NOT NULL,
	`run_id` text NOT NULL,
	`question` text NOT NULL,
	`summary` text NOT NULL,
	`facts_json` text NOT NULL,
	`unconfirmed_json` text NOT NULL,
	`sources_json` text NOT NULL,
	`created_by_id` text NOT NULL,
	`idempotency_key` text,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `research_packs_created_at_idx` ON `research_packs` (`created_at`,`id`);--> statement-breakpoint
CREATE UNIQUE INDEX `research_packs_idempotency_idx` ON `research_packs` (`created_by_id`,`idempotency_key`);