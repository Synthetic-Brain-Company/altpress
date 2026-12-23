CREATE TABLE `topics` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`name_key` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`default_subscription` text NOT NULL,
	`resend_key_version` integer NOT NULL,
	`resend_iv` text NOT NULL,
	`resend_ciphertext` text NOT NULL,
	`created_by_id` text NOT NULL,
	`created_at` integer NOT NULL,
	CONSTRAINT "topics_default_subscription_check" CHECK("topics"."default_subscription" in ('opt_in', 'opt_out'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `topics_name_key_unique` ON `topics` (`name_key`);--> statement-breakpoint
CREATE INDEX `topics_created_at_idx` ON `topics` (`created_at`,`id`);--> statement-breakpoint
ALTER TABLE `approval_requests` ADD `topic_id` text;--> statement-breakpoint
ALTER TABLE `issues` ADD `topic_id` text;