CREATE TABLE `agent_messages` (
	`session_id` integer NOT NULL,
	`seq` integer NOT NULL,
	`role` text NOT NULL,
	`content` text NOT NULL,
	`usage` text,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`session_id`, `seq`),
	FOREIGN KEY (`session_id`) REFERENCES `agent_sessions`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "agent_messages_role_ck" CHECK("agent_messages"."role" IN ('user', 'assistant', 'tool'))
);
--> statement-breakpoint
CREATE TABLE `agent_sessions` (
	`id` integer PRIMARY KEY NOT NULL,
	`public_id` text NOT NULL,
	`admin_user_id` integer NOT NULL,
	`channel_id` integer NOT NULL,
	`title` text NOT NULL,
	`status` text NOT NULL,
	`model` text,
	`lock_token` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`admin_user_id`) REFERENCES `admin_users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`channel_id`) REFERENCES `channels`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "agent_sessions_status_ck" CHECK("agent_sessions"."status" IN ('idle', 'running', 'awaiting_approval', 'error'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `agent_sessions_public_id_uq` ON `agent_sessions` (`public_id`);--> statement-breakpoint
CREATE INDEX `agent_sessions_admin_idx` ON `agent_sessions` (`admin_user_id`,`updated_at`);--> statement-breakpoint
CREATE TABLE `agent_tool_calls` (
	`id` integer PRIMARY KEY NOT NULL,
	`session_id` integer NOT NULL,
	`message_seq` integer NOT NULL,
	`call_id` text NOT NULL,
	`name` text NOT NULL,
	`input` text NOT NULL,
	`risk` text NOT NULL,
	`status` text NOT NULL,
	`result_summary` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`session_id`) REFERENCES `agent_sessions`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "agent_tool_calls_risk_ck" CHECK("agent_tool_calls"."risk" IN ('read', 'write', 'destructive', 'money', 'external')),
	CONSTRAINT "agent_tool_calls_status_ck" CHECK("agent_tool_calls"."status" IN ('pending_approval', 'approved', 'rejected', 'running', 'done', 'failed'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `agent_tool_calls_call_uq` ON `agent_tool_calls` (`session_id`,`call_id`);--> statement-breakpoint
CREATE INDEX `agent_tool_calls_message_idx` ON `agent_tool_calls` (`session_id`,`message_seq`);