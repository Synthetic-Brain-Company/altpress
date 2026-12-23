CREATE TABLE `email_links` (
	`issue_id` text NOT NULL,
	`position` integer NOT NULL,
	`url` text NOT NULL,
	`clicks` integer DEFAULT 0 NOT NULL,
	`filtered_clicks` integer DEFAULT 0 NOT NULL,
	PRIMARY KEY(`issue_id`, `position`)
);
