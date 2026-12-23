CREATE TABLE `consents` (
	`id` text PRIMARY KEY NOT NULL,
	`subscriber_id` text NOT NULL,
	`level` integer NOT NULL,
	`given` integer NOT NULL,
	`wording` text NOT NULL,
	`source` text NOT NULL,
	`created_at` integer NOT NULL,
	CONSTRAINT "consents_level_check" CHECK("consents"."level" = 2)
);
--> statement-breakpoint
CREATE INDEX `consents_subscriber_idx` ON `consents` (`subscriber_id`,`created_at`);