CREATE TABLE `issue_mail_events` (
	`id` text PRIMARY KEY NOT NULL,
	`issue_id` text NOT NULL,
	`kind` text NOT NULL,
	`created_at` integer NOT NULL,
	CONSTRAINT "issue_mail_events_kind_check" CHECK("issue_mail_events"."kind" in ('delivered', 'bounced', 'complained'))
);
--> statement-breakpoint
CREATE INDEX `issue_mail_events_issue_idx` ON `issue_mail_events` (`issue_id`,`kind`);--> statement-breakpoint
ALTER TABLE `issues` ADD `broadcast_fingerprint` text;--> statement-breakpoint
CREATE INDEX `issues_broadcast_fingerprint_idx` ON `issues` (`broadcast_fingerprint`);