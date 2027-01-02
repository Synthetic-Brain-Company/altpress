CREATE TABLE `site_views` (
	`id` text PRIMARY KEY NOT NULL,
	`at` integer NOT NULL,
	`day` text NOT NULL,
	`path` text NOT NULL,
	`referrer` text,
	`country` text,
	`device` text NOT NULL,
	`visitor` text NOT NULL,
	`seconds` integer DEFAULT 0 NOT NULL,
	`depth` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE INDEX `site_views_day_idx` ON `site_views` (`day`);--> statement-breakpoint
CREATE INDEX `site_views_visitor_day_idx` ON `site_views` (`visitor`,`day`);