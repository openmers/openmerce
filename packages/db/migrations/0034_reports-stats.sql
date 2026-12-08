CREATE TABLE `stats_applied_events` (
	`event_public_id` text PRIMARY KEY NOT NULL
);
--> statement-breakpoint
CREATE TABLE `stats_daily_products` (
	`day` text NOT NULL,
	`channel_id` integer NOT NULL,
	`currency` text NOT NULL,
	`variant_id` integer NOT NULL,
	`quantity` integer DEFAULT 0 NOT NULL,
	`net_amount` integer DEFAULT 0 NOT NULL,
	`refunded_quantity` integer DEFAULT 0 NOT NULL,
	PRIMARY KEY(`day`, `channel_id`, `currency`, `variant_id`),
	FOREIGN KEY (`channel_id`) REFERENCES `channels`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`variant_id`) REFERENCES `product_variants`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "stats_daily_products_day_ck" CHECK(length("stats_daily_products"."day") = 10),
	CONSTRAINT "stats_daily_products_currency_ck" CHECK(length("stats_daily_products"."currency") = 3)
);
--> statement-breakpoint
CREATE INDEX `stats_daily_products_channel_day_idx` ON `stats_daily_products` (`channel_id`,`day`);--> statement-breakpoint
CREATE TABLE `stats_daily_sales` (
	`day` text NOT NULL,
	`channel_id` integer NOT NULL,
	`currency` text NOT NULL,
	`order_count` integer DEFAULT 0 NOT NULL,
	`gross` integer DEFAULT 0 NOT NULL,
	`discount` integer DEFAULT 0 NOT NULL,
	`net` integer DEFAULT 0 NOT NULL,
	`tax` integer DEFAULT 0 NOT NULL,
	`shipping` integer DEFAULT 0 NOT NULL,
	`refunded_amount` integer DEFAULT 0 NOT NULL,
	`refund_count` integer DEFAULT 0 NOT NULL,
	PRIMARY KEY(`day`, `channel_id`, `currency`),
	FOREIGN KEY (`channel_id`) REFERENCES `channels`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "stats_daily_sales_day_ck" CHECK(length("stats_daily_sales"."day") = 10),
	CONSTRAINT "stats_daily_sales_currency_ck" CHECK(length("stats_daily_sales"."currency") = 3)
);
--> statement-breakpoint
CREATE INDEX `stats_daily_sales_channel_day_idx` ON `stats_daily_sales` (`channel_id`,`day`);