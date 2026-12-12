import { sql } from "drizzle-orm"
import { check, index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core"
import { adminUsers } from "./admin-auth"
import { products, productVariants } from "./catalog-products"
import { createdAt, publicId, updatedAt } from "./columns"
import { customers } from "./customers"
import { orderLines } from "./order-lines"

export const reviewStatuses = ["pending", "approved", "flagged", "rejected"] as const
export const reviewSources = ["storefront", "import", "invite"] as const

// Product reviews built-in app (09-built-in-apps/04-urun-yorumlari §1). Media, stored stats
// and review requests come in later slices; the rating aggregate is computed from this table for now.
export const reviews = sqliteTable(
  "bia_reviews_reviews",
  {
    id: integer("id").primaryKey(),
    publicId: publicId(),
    productId: integer("product_id")
      .notNull()
      .references(() => products.id),
    variantId: integer("variant_id").references(() => productVariants.id),
    // Null for imported reviews and after the author is anonymized.
    customerId: integer("customer_id").references(() => customers.id),
    // The delivered order line behind a verified purchase.
    orderLineId: integer("order_line_id").references(() => orderLines.id),
    rating: integer("rating").notNull(),
    title: text("title"),
    body: text("body").notNull(),
    displayName: text("display_name").notNull(),
    status: text("status", { enum: reviewStatuses }).notNull().default("pending"),
    verifiedPurchase: integer("verified_purchase", { mode: "boolean" }).notNull().default(false),
    locale: text("locale").notNull(),
    source: text("source", { enum: reviewSources }).notNull().default("storefront"),
    helpfulCount: integer("helpful_count").notNull().default(0),
    createdAt: createdAt(),
    // Moderation changes `status`; `edited_at` is the author's own edit.
    updatedAt: updatedAt(),
    editedAt: integer("edited_at"),
    // One editable store reply (§2), kept on the review instead of a separate responses table.
    replyBody: text("reply_body"),
    repliedAt: integer("replied_at"),
    // Null when an app, API key or the system replied.
    replyAdminId: integer("reply_admin_id").references(() => adminUsers.id),
  },
  (t) => [
    uniqueIndex("bia_reviews_reviews_public_id_uq").on(t.publicId),
    // One review per customer and product; imported and anonymized reviews have no customer.
    uniqueIndex("bia_reviews_reviews_customer_product_uq")
      .on(t.customerId, t.productId)
      .where(sql`${t.customerId} IS NOT NULL`),
    index("bia_reviews_reviews_product_idx").on(t.productId, t.status, t.createdAt),
    index("bia_reviews_reviews_queue_idx").on(t.status, t.createdAt),
    check("bia_reviews_reviews_rating_ck", sql`${t.rating} BETWEEN 1 AND 5`),
    check(
      "bia_reviews_reviews_status_ck",
      sql`${t.status} IN ('pending', 'approved', 'flagged', 'rejected')`,
    ),
    check("bia_reviews_reviews_source_ck", sql`${t.source} IN ('storefront', 'import', 'invite')`),
  ],
)
