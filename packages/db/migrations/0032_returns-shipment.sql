ALTER TABLE `returns` ADD `shipment_status` text CONSTRAINT "returns_shipment_status_ck" CHECK("shipment_status" IN ('awaiting', 'shipped', 'delivered'));--> statement-breakpoint
ALTER TABLE `returns` ADD `shipment_carrier` text;--> statement-breakpoint
ALTER TABLE `returns` ADD `tracking_number` text;
