CREATE TABLE `menu_items` (
	`id` integer PRIMARY KEY NOT NULL,
	`menu_id` integer NOT NULL,
	`parent_id` integer,
	`position` integer NOT NULL,
	`label` text NOT NULL,
	`target_type` text NOT NULL,
	`target` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`menu_id`) REFERENCES `menus`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`parent_id`) REFERENCES `menu_items`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "menu_items_target_type_ck" CHECK("menu_items"."target_type" IN ('url', 'collection', 'product', 'page', 'post')),
	CONSTRAINT "menu_items_label_ck" CHECK(length("menu_items"."label") BETWEEN 1 AND 120),
	CONSTRAINT "menu_items_position_ck" CHECK("menu_items"."position" >= 0)
);
--> statement-breakpoint
CREATE INDEX `menu_items_menu_parent_position_idx` ON `menu_items` (`menu_id`,`parent_id`,`position`);--> statement-breakpoint
CREATE TABLE `menus` (
	`id` integer PRIMARY KEY NOT NULL,
	`public_id` text NOT NULL,
	`channel_id` integer NOT NULL,
	`handle` text NOT NULL,
	`title` text NOT NULL,
	`version` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`channel_id`) REFERENCES `channels`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "menus_handle_ck" CHECK(length("menus"."handle") BETWEEN 1 AND 40 AND "menus"."handle" NOT GLOB '*[^a-z0-9-]*'),
	CONSTRAINT "menus_title_ck" CHECK(length("menus"."title") BETWEEN 1 AND 200)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `menus_public_id_uq` ON `menus` (`public_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `menus_channel_handle_uq` ON `menus` (`channel_id`,`handle`);