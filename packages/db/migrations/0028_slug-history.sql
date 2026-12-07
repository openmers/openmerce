CREATE TABLE `slug_history` (
	`entity_type` text NOT NULL,
	`entity_id` integer NOT NULL,
	`lang` text NOT NULL,
	`slug` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `slug_history_uq` ON `slug_history` (`entity_type`,`lang`,`slug`);--> statement-breakpoint
CREATE INDEX `slug_history_entity_idx` ON `slug_history` (`entity_type`,`entity_id`);