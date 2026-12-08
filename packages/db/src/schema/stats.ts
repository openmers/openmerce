import { sql } from "drizzle-orm"
import { check, index, integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core"
import { productVariants } from "./catalog-products"
import { channels } from "./channels"

// 05-ticaret/16-raporlama.md section 2: daily report summaries, money in integer minor units,
// no personal data. Deltas are applied from outbox events; `stats_applied_events` makes the
// consumer idempotent (event public id) and is written in the same atomic() as the deltas.

export const statsDailySales = sqliteTable(
  "stats_daily_sales",
  {
    // `YYYY-MM-DD` in the channel's IANA time zone (features/reports/time/channelDay).
    day: text("day").notNull(),
    channelId: integer("channel_id")
      .notNull()
      .references(() => channels.id),
    currency: text("currency").notNull(),
    orderCount: integer("order_count").notNull().default(0),
    gross: integer("gross").notNull().default(0),
    discount: integer("discount").notNull().default(0),
    net: integer("net").notNull().default(0),
    tax: integer("tax").notNull().default(0),
    shipping: integer("shipping").notNull().default(0),
    refundedAmount: integer("refunded_amount").notNull().default(0),
    refundCount: integer("refund_count").notNull().default(0),
  },
  (t) => [
    primaryKey({ columns: [t.day, t.channelId, t.currency] }),
    index("stats_daily_sales_channel_day_idx").on(t.channelId, t.day),
    check("stats_daily_sales_day_ck", sql`length(${t.day}) = 10`),
    check("stats_daily_sales_currency_ck", sql`length(${t.currency}) = 3`),
  ],
)

export const statsDailyProducts = sqliteTable(
  "stats_daily_products",
  {
    day: text("day").notNull(),
    channelId: integer("channel_id")
      .notNull()
      .references(() => channels.id),
    currency: text("currency").notNull(),
    variantId: integer("variant_id")
      .notNull()
      .references(() => productVariants.id),
    quantity: integer("quantity").notNull().default(0),
    netAmount: integer("net_amount").notNull().default(0),
    refundedQuantity: integer("refunded_quantity").notNull().default(0),
  },
  (t) => [
    primaryKey({ columns: [t.day, t.channelId, t.currency, t.variantId] }),
    index("stats_daily_products_channel_day_idx").on(t.channelId, t.day),
    check("stats_daily_products_day_ck", sql`length(${t.day}) = 10`),
    check("stats_daily_products_currency_ck", sql`length(${t.currency}) = 3`),
  ],
)

export const statsAppliedEvents = sqliteTable("stats_applied_events", {
  // `outbox.public_id` of the delivered event.
  eventPublicId: text("event_public_id").primaryKey(),
})
