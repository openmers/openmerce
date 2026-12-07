CREATE TABLE `facet_channels` (
	`facet_id` integer NOT NULL,
	`channel_id` integer NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`facet_id`, `channel_id`),
	FOREIGN KEY (`facet_id`) REFERENCES `facets`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`channel_id`) REFERENCES `channels`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `facet_channels_channel_idx` ON `facet_channels` (`channel_id`,`facet_id`);--> statement-breakpoint
CREATE TABLE `facet_value_channels` (
	`facet_value_id` integer NOT NULL,
	`channel_id` integer NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`facet_value_id`, `channel_id`),
	FOREIGN KEY (`facet_value_id`) REFERENCES `facet_values`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`channel_id`) REFERENCES `channels`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `facet_value_channels_channel_idx` ON `facet_value_channels` (`channel_id`,`facet_value_id`);--> statement-breakpoint
CREATE TABLE `media_channels` (
	`media_id` integer NOT NULL,
	`channel_id` integer NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`media_id`, `channel_id`),
	FOREIGN KEY (`media_id`) REFERENCES `media`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`channel_id`) REFERENCES `channels`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `media_channels_channel_idx` ON `media_channels` (`channel_id`,`media_id`);--> statement-breakpoint
-- Backfill: existing media, facets and facet values stay visible in every existing channel.
INSERT INTO `media_channels` (`media_id`, `channel_id`, `created_at`)
SELECT `media`.`id`, `channels`.`id`, CAST(unixepoch('subsec') * 1000 AS integer) FROM `media` CROSS JOIN `channels`;--> statement-breakpoint
INSERT INTO `facet_channels` (`facet_id`, `channel_id`, `created_at`)
SELECT `facets`.`id`, `channels`.`id`, CAST(unixepoch('subsec') * 1000 AS integer) FROM `facets` CROSS JOIN `channels`;--> statement-breakpoint
INSERT INTO `facet_value_channels` (`facet_value_id`, `channel_id`, `created_at`)
SELECT `facet_values`.`id`, `channels`.`id`, CAST(unixepoch('subsec') * 1000 AS integer) FROM `facet_values` CROSS JOIN `channels`;
