CREATE TABLE `bia_reviews_reviews` (
	`id` integer PRIMARY KEY NOT NULL,
	`public_id` text NOT NULL,
	`product_id` integer NOT NULL,
	`variant_id` integer,
	`customer_id` integer,
	`order_line_id` integer,
	`rating` integer NOT NULL,
	`title` text,
	`body` text NOT NULL,
	`display_name` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`verified_purchase` integer DEFAULT false NOT NULL,
	`locale` text NOT NULL,
	`source` text DEFAULT 'storefront' NOT NULL,
	`helpful_count` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`edited_at` integer,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`variant_id`) REFERENCES `product_variants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`order_line_id`) REFERENCES `order_lines`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "bia_reviews_reviews_rating_ck" CHECK("bia_reviews_reviews"."rating" BETWEEN 1 AND 5),
	CONSTRAINT "bia_reviews_reviews_status_ck" CHECK("bia_reviews_reviews"."status" IN ('pending', 'approved', 'flagged', 'rejected')),
	CONSTRAINT "bia_reviews_reviews_source_ck" CHECK("bia_reviews_reviews"."source" IN ('storefront', 'import', 'invite'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `bia_reviews_reviews_public_id_uq` ON `bia_reviews_reviews` (`public_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `bia_reviews_reviews_customer_product_uq` ON `bia_reviews_reviews` (`customer_id`,`product_id`) WHERE "bia_reviews_reviews"."customer_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX `bia_reviews_reviews_product_idx` ON `bia_reviews_reviews` (`product_id`,`status`,`created_at`);--> statement-breakpoint
CREATE INDEX `bia_reviews_reviews_queue_idx` ON `bia_reviews_reviews` (`status`,`created_at`);