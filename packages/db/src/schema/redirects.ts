import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core"
import { channels } from "./channels"
import { createdAt, updatedAt } from "./columns"

// Manual/imported URL redirects per channel (0029). `hits` is stored but not updated by the
// read-only storefront lookup yet; a redirect is unique per channel and source path.
export const redirects = sqliteTable(
  "redirects",
  {
    id: integer("id").primaryKey(),
    channelId: integer("channel_id")
      .notNull()
      .references(() => channels.id),
    fromPath: text("from_path").notNull(),
    toPath: text("to_path").notNull(),
    /** 301 or 302. */
    status: integer("status").notNull(),
    hits: integer("hits").notNull().default(0),
    source: text("source", { enum: ["manual", "import", "auto"] }).notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("redirects_channel_from_uq").on(t.channelId, t.fromPath),
    index("redirects_channel_to_idx").on(t.channelId, t.toPath),
  ],
)
