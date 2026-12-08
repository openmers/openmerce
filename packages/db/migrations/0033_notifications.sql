CREATE TABLE `notification_log` (
	`id` integer PRIMARY KEY NOT NULL,
	`type` text NOT NULL,
	`channel` text NOT NULL,
	`sales_channel_id` integer NOT NULL,
	`recipient` text NOT NULL,
	`status` text NOT NULL,
	`provider_id` text,
	`outbox_public_id` text NOT NULL,
	`error` text,
	`created_at` integer NOT NULL,
	CONSTRAINT "notification_log_channel_ck" CHECK("notification_log"."channel" IN ('email', 'sms')),
	CONSTRAINT "notification_log_status_ck" CHECK("notification_log"."status" IN ('sent', 'failed', 'skipped_no_provider'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `notification_log_outbox_uq` ON `notification_log` (`outbox_public_id`);--> statement-breakpoint
CREATE INDEX `notification_log_channel_created_idx` ON `notification_log` (`sales_channel_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `notification_settings` (
	`id` integer PRIMARY KEY NOT NULL,
	`sales_channel_id` integer NOT NULL,
	`type` text NOT NULL,
	`channel` text NOT NULL,
	`enabled` integer DEFAULT true NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`sales_channel_id`) REFERENCES `channels`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "notification_settings_channel_ck" CHECK("notification_settings"."channel" IN ('email', 'sms'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `notification_settings_type_channel_uq` ON `notification_settings` (`sales_channel_id`,`type`,`channel`);--> statement-breakpoint
CREATE TABLE `notification_templates` (
	`id` integer PRIMARY KEY NOT NULL,
	`type` text NOT NULL,
	`channel` text NOT NULL,
	`sales_channel_id` integer NOT NULL,
	`lang` text NOT NULL,
	`subject` text,
	`body` text DEFAULT '' NOT NULL,
	`version` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`sales_channel_id`) REFERENCES `channels`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "notification_templates_channel_ck" CHECK("notification_templates"."channel" IN ('email', 'sms'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `notification_templates_type_channel_uq` ON `notification_templates` (`type`,`channel`,`sales_channel_id`,`lang`);