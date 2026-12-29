ALTER TABLE `research_packs` ADD `deleted_at` integer;--> statement-breakpoint
CREATE INDEX `research_packs_deleted_at_idx` ON `research_packs` (`deleted_at`,`id`);