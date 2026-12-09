CREATE TABLE `documents` (
	`id` integer PRIMARY KEY NOT NULL,
	`order_id` integer NOT NULL,
	`kind` text NOT NULL,
	`version` integer NOT NULL,
	`content_hash` text NOT NULL,
	`r2_key` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "documents_kind_ck" CHECK("documents"."kind" IN ('order_summary', 'packing_slip', 'delivery_note'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `documents_order_kind_version_uq` ON `documents` (`order_id`,`kind`,`version`);