import { sql } from "drizzle-orm"
import { index, integer, sqliteTable, uniqueIndex } from "drizzle-orm/sqlite-core"
import { products, productVariants } from "./catalog-products"
import { channels } from "./channels"
import { createdAt } from "./columns"
import { customers } from "./customers"

// Favourites built-in app (09-built-in-apps/03-favori-listesi): one list per customer and channel,
// so rows key on the customer directly. Sharing, quantity and price-drop columns come in later slices.
export const wishlistItems = sqliteTable(
  "bia_wishlist_items",
  {
    id: integer("id").primaryKey(),
    channelId: integer("channel_id")
      .notNull()
      .references(() => channels.id),
    customerId: integer("customer_id")
      .notNull()
      .references(() => customers.id),
    productId: integer("product_id")
      .notNull()
      .references(() => products.id),
    variantId: integer("variant_id").references(() => productVariants.id),
    createdAt: createdAt(),
  },
  (t) => [
    // NULLs are not equal in a unique index, so the product-level row needs the coalesce.
    uniqueIndex("bia_wishlist_items_uq").on(
      t.channelId,
      t.customerId,
      t.productId,
      sql`coalesce(${t.variantId}, 0)`,
    ),
    index("bia_wishlist_items_customer_idx").on(t.customerId, t.channelId, t.createdAt),
  ],
)
