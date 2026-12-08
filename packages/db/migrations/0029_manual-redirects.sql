CREATE TABLE `redirects` (
	`id` integer PRIMARY KEY NOT NULL,
	`channel_id` integer NOT NULL,
	`from_path` text NOT NULL,
	`to_path` text NOT NULL,
	`status` integer NOT NULL,
	`hits` integer DEFAULT 0 NOT NULL,
	`source` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`channel_id`) REFERENCES `channels`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `redirects_channel_from_uq` ON `redirects` (`channel_id`,`from_path`);--> statement-breakpoint
CREATE INDEX `redirects_channel_to_idx` ON `redirects` (`channel_id`,`to_path`);