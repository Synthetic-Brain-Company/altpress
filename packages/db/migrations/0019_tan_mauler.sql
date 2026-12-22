CREATE TABLE `issues` (
	`id` text PRIMARY KEY NOT NULL,
	`post_id` text NOT NULL,
	`status` text DEFAULT 'queued' NOT NULL,
	`scheduled_for` integer,
	`requested_by_type` text NOT NULL,
	`requested_by_id` text NOT NULL,
	`approval_id` text,
	`idempotency_key` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT "issues_status_check" CHECK("issues"."status" in ('queued', 'sending', 'sent', 'failed')),
	CONSTRAINT "issues_requested_by_type_check" CHECK("issues"."requested_by_type" in ('user', 'agent_key'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `issues_post_id_unique` ON `issues` (`post_id`);--> statement-breakpoint
CREATE INDEX `issues_created_at_idx` ON `issues` (`created_at`,`id`);--> statement-breakpoint
CREATE UNIQUE INDEX `issues_idempotency_idx` ON `issues` (`requested_by_id`,`idempotency_key`);