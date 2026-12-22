ALTER TABLE `issues` ADD `broadcast_key_version` integer;--> statement-breakpoint
ALTER TABLE `issues` ADD `broadcast_iv` text;--> statement-breakpoint
ALTER TABLE `issues` ADD `broadcast_ciphertext` text;--> statement-breakpoint
ALTER TABLE `issues` ADD `sent_at` integer;--> statement-breakpoint
ALTER TABLE `issues` ADD `recipient_count` integer;--> statement-breakpoint
ALTER TABLE `issues` ADD `failure` text DEFAULT '' NOT NULL;