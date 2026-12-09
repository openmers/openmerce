import { sql } from "drizzle-orm"
import { check, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core"
import { createdAt } from "./columns"
import { orders } from "./orders"

// 05-ticaret/17-belgeler.md: a printable order document is a versioned snapshot. The generated HTML
// lives at `private/documents/<order public id>/<kind>-<content hash>.html`; older versions stay.
export const documentKinds = ["order_summary", "packing_slip", "delivery_note"] as const

export const documents = sqliteTable(
  "documents",
  {
    id: integer("id").primaryKey(),
    orderId: integer("order_id")
      .notNull()
      .references(() => orders.id),
    kind: text("kind", { enum: documentKinds }).notNull(),
    version: integer("version").notNull(),
    contentHash: text("content_hash").notNull(),
    r2Key: text("r2_key").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    // The latest version is read by `(order_id, kind)` ordered by `version`; this index serves both.
    uniqueIndex("documents_order_kind_version_uq").on(t.orderId, t.kind, t.version),
    check(
      "documents_kind_ck",
      sql`${t.kind} IN ('order_summary', 'packing_slip', 'delivery_note')`,
    ),
  ],
)
