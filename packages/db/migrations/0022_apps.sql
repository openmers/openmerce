CREATE TABLE `app_installations` (
	`id` integer PRIMARY KEY NOT NULL,
	`public_id` text NOT NULL,
	`app_key` text NOT NULL,
	`kind` text NOT NULL,
	`name` text NOT NULL,
	`manifest_url` text,
	`app_version` text,
	`manifest` text NOT NULL,
	`pending_manifest` text,
	`permissions` text NOT NULL,
	`channel_ids` text,
	`token_prefix` text NOT NULL,
	`token_hash` text NOT NULL,
	`token_last_used_at` integer,
	`status` text NOT NULL,
	`webhooks_suspended_at` integer,
	`consecutive_failures` integer DEFAULT 0 NOT NULL,
	`trusted` integer DEFAULT false NOT NULL,
	`agent_tools_enabled` integer DEFAULT true NOT NULL,
	`disabled_agent_tools` text DEFAULT '[]' NOT NULL,
	`installed_by_admin_id` integer NOT NULL,
	`uninstalled_at` integer,
	`version` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`installed_by_admin_id`) REFERENCES `admin_users`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "app_installations_kind_ck" CHECK("app_installations"."kind" IN ('manifest', 'private')),
	CONSTRAINT "app_installations_status_ck" CHECK("app_installations"."status" IN ('installing', 'active', 'uninstalled')),
	CONSTRAINT "app_installations_permissions_ck" CHECK(json_type("app_installations"."permissions") = 'array'),
	CONSTRAINT "app_installations_channel_ids_ck" CHECK("app_installations"."channel_ids" IS NULL OR json_type("app_installations"."channel_ids") = 'array'),
	CONSTRAINT "app_installations_disabled_tools_ck" CHECK(json_type("app_installations"."disabled_agent_tools") = 'array'),
	CONSTRAINT "app_installations_failures_ck" CHECK("app_installations"."consecutive_failures" >= 0),
	CONSTRAINT "app_installations_version_ck" CHECK("app_installations"."version" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `app_installations_public_id_uq` ON `app_installations` (`public_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `app_installations_token_hash_uq` ON `app_installations` (`token_hash`);--> statement-breakpoint
CREATE UNIQUE INDEX `app_installations_app_key_uq` ON `app_installations` (`app_key`) WHERE "app_installations"."status" <> 'uninstalled';--> statement-breakpoint
CREATE INDEX `app_installations_status_idx` ON `app_installations` (`status`);