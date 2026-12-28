CREATE TABLE `agent_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`agent` text NOT NULL,
	`status` text DEFAULT 'running' NOT NULL,
	`model` text NOT NULL,
	`started_by_type` text NOT NULL,
	`started_by_id` text NOT NULL,
	`tokens_in` integer DEFAULT 0 NOT NULL,
	`tokens_out` integer DEFAULT 0 NOT NULL,
	`cost_micros` integer DEFAULT 0 NOT NULL,
	`error_code` text,
	`created_at` integer NOT NULL,
	`ended_at` integer,
	CONSTRAINT "agent_runs_status_check" CHECK("agent_runs"."status" in ('running', 'done', 'failed'))
);
--> statement-breakpoint
CREATE INDEX `agent_runs_agent_created_idx` ON `agent_runs` (`agent`,`created_at`);