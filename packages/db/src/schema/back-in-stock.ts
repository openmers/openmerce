import { sql } from "drizzle-orm"
import { check, index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core"
import { productVariants } from "./catalog-products"
import { channels } from "./channels"
import { createdAt } from "./columns"
import { customers } from "./customers"

// "Notify me when back in stock" built-in app: one row per channel, variant and e-mail. The e-mail is
// stored trimmed and lower-cased; `notified_at` is set once the notice is sent (sending is a later slice).
export const backInStockSubscriptions = sqliteTable(
  "bia_back_in_stock_subscriptions",
  {
    id: integer("id").primaryKey(),
    channelId: integer("channel_id")
      .notNull()
      .references(() => channels.id),
    variantId: integer("variant_id")
      .notNull()
      .references(() => productVariants.id),
    email: text("email").notNull(),
    // Set only when a signed-in customer subscribes their own address.
    customerId: integer("customer_id").references(() => customers.id),
    locale: text("locale").notNull(),
    createdAt: createdAt(),
    notifiedAt: integer("notified_at"),
  },
  (t) => [
    uniqueIndex("bia_back_in_stock_subscriptions_uq").on(t.channelId, t.variantId, t.email),
    index("bia_back_in_stock_subscriptions_email_idx").on(t.email, t.channelId),
    index("bia_back_in_stock_subscriptions_customer_idx").on(t.customerId),
    check("bia_back_in_stock_subscriptions_email_ck", sql`${t.email} = lower(trim(${t.email}))`),
  ],
)
