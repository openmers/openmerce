CREATE TABLE `admin_invites` (
	`id` integer PRIMARY KEY NOT NULL,
	`admin_user_id` integer NOT NULL,
	`token_hash` text NOT NULL,
	`expires_at` integer NOT NULL,
	`accepted_at` integer,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`admin_user_id`) REFERENCES `admin_users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `admin_invites_hash_uq` ON `admin_invites` (`token_hash`);--> statement-breakpoint
CREATE INDEX `admin_invites_admin_user_idx` ON `admin_invites` (`admin_user_id`,`accepted_at`);--> statement-breakpoint
CREATE INDEX `admin_invites_expires_idx` ON `admin_invites` (`expires_at`);--> statement-breakpoint
CREATE TABLE `auth_handoffs` (
	`id` integer PRIMARY KEY NOT NULL,
	`user_id` integer NOT NULL,
	`token_hash` text NOT NULL,
	`expires_at` integer NOT NULL,
	`used_at` integer,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `auth_handoffs_hash_uq` ON `auth_handoffs` (`token_hash`);--> statement-breakpoint
CREATE INDEX `auth_handoffs_user_idx` ON `auth_handoffs` (`user_id`,`used_at`);--> statement-breakpoint
CREATE INDEX `auth_handoffs_expires_idx` ON `auth_handoffs` (`expires_at`);