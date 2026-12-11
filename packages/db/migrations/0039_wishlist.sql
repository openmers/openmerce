CREATE TABLE `bia_wishlist_items` (
	`id` integer PRIMARY KEY NOT NULL,
	`channel_id` integer NOT NULL,
	`customer_id` integer NOT NULL,
	`product_id` integer NOT NULL,
	`variant_id` integer,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`channel_id`) REFERENCES `channels`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`variant_id`) REFERENCES `product_variants`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `bia_wishlist_items_uq` ON `bia_wishlist_items` (`channel_id`,`customer_id`,`product_id`,coalesce(`variant_id`, 0));--> statement-breakpoint
CREATE INDEX `bia_wishlist_items_customer_idx` ON `bia_wishlist_items` (`customer_id`,`channel_id`,`created_at`);