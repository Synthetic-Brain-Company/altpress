CREATE TABLE `term_redirects` (
	`kind` text NOT NULL,
	`old_slug` text NOT NULL,
	`term_id` text NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`kind`, `old_slug`),
	CONSTRAINT "term_redirects_kind_check" CHECK("term_redirects"."kind" in ('tag', 'category'))
);
--> statement-breakpoint
CREATE INDEX `term_redirects_term_idx` ON `term_redirects` (`term_id`);