ALTER TABLE `bia_reviews_reviews` ADD `reply_body` text;--> statement-breakpoint
ALTER TABLE `bia_reviews_reviews` ADD `replied_at` integer;--> statement-breakpoint
ALTER TABLE `bia_reviews_reviews` ADD `reply_admin_id` integer REFERENCES admin_users(id);