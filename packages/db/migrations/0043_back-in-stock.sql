CREATE TABLE `bia_back_in_stock_subscriptions` (
	`id` integer PRIMARY KEY NOT NULL,
	`channel_id` integer NOT NULL,
	`variant_id` integer NOT NULL,
	`email` text NOT NULL,
	`customer_id` integer,
	`locale` text NOT NULL,
	`created_at` integer NOT NULL,
	`notified_at` integer,
	FOREIGN KEY (`channel_id`) REFERENCES `channels`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`variant_id`) REFERENCES `product_variants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "bia_back_in_stock_subscriptions_email_ck" CHECK("bia_back_in_stock_subscriptions"."email" = lower(trim("bia_back_in_stock_subscriptions"."email")))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `bia_back_in_stock_subscriptions_uq` ON `bia_back_in_stock_subscriptions` (`channel_id`,`variant_id`,`email`);--> statement-breakpoint
CREATE INDEX `bia_back_in_stock_subscriptions_email_idx` ON `bia_back_in_stock_subscriptions` (`email`,`channel_id`);--> statement-breakpoint
CREATE INDEX `bia_back_in_stock_subscriptions_customer_idx` ON `bia_back_in_stock_subscriptions` (`customer_id`);