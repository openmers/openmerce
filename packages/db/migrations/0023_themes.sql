CREATE TABLE `channel_themes` (
	`channel_id` integer PRIMARY KEY NOT NULL,
	`theme_build_id` integer NOT NULL,
	`previous_build_id` integer,
	`published_at` integer NOT NULL,
	`published_by_admin_id` integer,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`channel_id`) REFERENCES `channels`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`theme_build_id`) REFERENCES `theme_builds`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`previous_build_id`) REFERENCES `theme_builds`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`published_by_admin_id`) REFERENCES `admin_users`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "channel_themes_previous_ck" CHECK("channel_themes"."previous_build_id" IS NULL OR "channel_themes"."previous_build_id" <> "channel_themes"."theme_build_id")
);
--> statement-breakpoint
CREATE INDEX `channel_themes_previous_idx` ON `channel_themes` (`previous_build_id`);--> statement-breakpoint
CREATE TABLE `theme_builds` (
	`id` integer PRIMARY KEY NOT NULL,
	`public_id` text NOT NULL,
	`theme_id` integer NOT NULL,
	`commit_sha` text NOT NULL,
	`integrity_digest` text,
	`state` text NOT NULL,
	`log_ref` text,
	`output_ref` text,
	`shell_version` text NOT NULL,
	`size_report` text,
	`expired_at` integer,
	`created_by_admin_id` integer,
	`created_at` integer NOT NULL,
	`finished_at` integer,
	FOREIGN KEY (`theme_id`) REFERENCES `themes`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`created_by_admin_id`) REFERENCES `admin_users`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "theme_builds_state_ck" CHECK("theme_builds"."state" IN ('queued', 'building', 'ready', 'failed')),
	CONSTRAINT "theme_builds_size_report_ck" CHECK("theme_builds"."size_report" IS NULL OR json_type("theme_builds"."size_report") = 'object')
);
--> statement-breakpoint
CREATE UNIQUE INDEX `theme_builds_public_id_uq` ON `theme_builds` (`public_id`);--> statement-breakpoint
CREATE INDEX `theme_builds_theme_created_idx` ON `theme_builds` (`theme_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `theme_builds_state_idx` ON `theme_builds` (`state`);--> statement-breakpoint
CREATE TABLE `theme_settings` (
	`channel_id` integer NOT NULL,
	`theme_id` integer NOT NULL,
	`settings` text DEFAULT '{}' NOT NULL,
	`draft` text,
	`version` integer DEFAULT 0 NOT NULL,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`channel_id`, `theme_id`),
	FOREIGN KEY (`channel_id`) REFERENCES `channels`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`theme_id`) REFERENCES `themes`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "theme_settings_published_ck" CHECK(json_type("theme_settings"."settings") = 'object'),
	CONSTRAINT "theme_settings_draft_ck" CHECK("theme_settings"."draft" IS NULL OR json_type("theme_settings"."draft") = 'object'),
	CONSTRAINT "theme_settings_version_ck" CHECK("theme_settings"."version" >= 0)
);
--> statement-breakpoint
CREATE TABLE `themes` (
	`id` integer PRIMARY KEY NOT NULL,
	`public_id` text NOT NULL,
	`name` text NOT NULL,
	`source` text NOT NULL,
	`repo` text,
	`branch` text,
	`github_installation_id` integer,
	`status` text DEFAULT 'active' NOT NULL,
	`auto_publish` integer DEFAULT false NOT NULL,
	`source_digest` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT "themes_source_ck" CHECK("themes"."source" IN ('builtin', 'github')),
	CONSTRAINT "themes_status_ck" CHECK("themes"."status" IN ('active', 'archived'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `themes_public_id_uq` ON `themes` (`public_id`);--> statement-breakpoint
CREATE INDEX `themes_repo_branch_idx` ON `themes` (`github_installation_id`,`repo`,`branch`);