CREATE TABLE `approval_requests` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`status` text DEFAULT 'waiting' NOT NULL,
	`target_type` text NOT NULL,
	`target_id` text NOT NULL,
	`title` text NOT NULL,
	`will_happen` text NOT NULL,
	`preview` text DEFAULT '' NOT NULL,
	`requested_by_type` text NOT NULL,
	`requested_by_id` text NOT NULL,
	`decided_by` text,
	`decided_at` integer,
	`expires_at` integer NOT NULL,
	`created_at` integer NOT NULL,
	CONSTRAINT "approval_status_check" CHECK("approval_requests"."status" in ('waiting', 'approved', 'rejected')),
	CONSTRAINT "approval_requested_by_type_check" CHECK("approval_requests"."requested_by_type" in ('user', 'agent_key'))
);
--> statement-breakpoint
CREATE INDEX `approval_requests_status_created_idx` ON `approval_requests` (`status`,`created_at`,`id`);--> statement-breakpoint
CREATE INDEX `approval_requests_requester_idx` ON `approval_requests` (`requested_by_id`,`created_at`);