CREATE TABLE `posts` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text DEFAULT 'post' NOT NULL,
	`title` text NOT NULL,
	`subtitle` text DEFAULT '' NOT NULL,
	`slug` text NOT NULL,
	`content` text NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`delivery` text DEFAULT 'none' NOT NULL,
	`created_by_type` text NOT NULL,
	`created_by_id` text NOT NULL,
	`idempotency_key` text,
	`scheduled_at` integer,
	`published_at` integer,
	`deleted_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT "posts_kind_check" CHECK("posts"."kind" in ('post', 'page')),
	CONSTRAINT "posts_status_check" CHECK("posts"."status" in ('draft', 'scheduled', 'published')),
	CONSTRAINT "posts_delivery_check" CHECK("posts"."delivery" in ('none', 'web', 'email', 'both')),
	CONSTRAINT "posts_created_by_type_check" CHECK("posts"."created_by_type" in ('user', 'agent_key'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `posts_slug_unique` ON `posts` (`slug`);--> statement-breakpoint
CREATE INDEX `posts_updated_at_idx` ON `posts` (`updated_at`,`id`);--> statement-breakpoint
CREATE INDEX `posts_status_updated_at_idx` ON `posts` (`status`,`updated_at`,`id`);--> statement-breakpoint
CREATE INDEX `posts_created_by_idx` ON `posts` (`created_by_id`,`updated_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `posts_idempotency_idx` ON `posts` (`created_by_id`,`idempotency_key`);