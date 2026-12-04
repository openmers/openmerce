ALTER TABLE `products` ADD `status` text DEFAULT 'active' NOT NULL CONSTRAINT "products_status_ck" CHECK("status" IN ('draft', 'active', 'archived'));
