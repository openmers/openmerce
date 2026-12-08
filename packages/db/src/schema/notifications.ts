import { sql } from "drizzle-orm"
import { check, index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core"
import { channels } from "./channels"
import { createdAt, updatedAt } from "./columns"

// 15-bildirimler: templates and per-channel settings; delivery rides the outbox. `notification_types`
// live in code, so there is no table. `notification_log` keeps history without an FK to channels.

export const notificationChannels = ["email", "sms"] as const
export const notificationLogStatuses = ["sent", "failed", "skipped_no_provider"] as const

export const notificationTemplates = sqliteTable(
  "notification_templates",
  {
    id: integer("id").primaryKey(),
    // type code documented in 15-bildirimler §2; built-in apps may add their own
    type: text("type").notNull(),
    channel: text("channel", { enum: notificationChannels }).notNull(),
    salesChannelId: integer("sales_channel_id")
      .notNull()
      .references(() => channels.id),
    lang: text("lang").notNull(),
    subject: text("subject"),
    body: text("body").notNull().default(""),
    version: integer("version").notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("notification_templates_type_channel_uq").on(
      t.type,
      t.channel,
      t.salesChannelId,
      t.lang,
    ),
    check("notification_templates_channel_ck", sql`${t.channel} IN ('email', 'sms')`),
  ],
)

export const notificationSettings = sqliteTable(
  "notification_settings",
  {
    id: integer("id").primaryKey(),
    salesChannelId: integer("sales_channel_id")
      .notNull()
      .references(() => channels.id),
    type: text("type").notNull(),
    channel: text("channel", { enum: notificationChannels }).notNull(),
    enabled: integer("enabled", { mode: "boolean" }).notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("notification_settings_type_channel_uq").on(t.salesChannelId, t.type, t.channel),
    check("notification_settings_channel_ck", sql`${t.channel} IN ('email', 'sms')`),
  ],
)

export const notificationLog = sqliteTable(
  "notification_log",
  {
    id: integer("id").primaryKey(),
    type: text("type").notNull(),
    channel: text("channel", { enum: notificationChannels }).notNull(),
    // no FK: the row survives a deleted sales channel (15-bildirimler §8 masked personal data)
    salesChannelId: integer("sales_channel_id").notNull(),
    // always masked; never the full address (features/notify/log/maskRecipient)
    recipient: text("recipient").notNull(),
    status: text("status", { enum: notificationLogStatuses }).notNull(),
    providerId: text("provider_id"),
    outboxPublicId: text("outbox_public_id").notNull(),
    error: text("error"),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("notification_log_outbox_uq").on(t.outboxPublicId),
    index("notification_log_channel_created_idx").on(t.salesChannelId, t.createdAt),
    check("notification_log_channel_ck", sql`${t.channel} IN ('email', 'sms')`),
    check(
      "notification_log_status_ck",
      sql`${t.status} IN ('sent', 'failed', 'skipped_no_provider')`,
    ),
  ],
)
