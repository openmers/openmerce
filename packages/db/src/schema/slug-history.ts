import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core"
import { createdAt } from "./columns"

// Old product slugs per language (0028): a changed slug is remembered so its URL can 301 to the
// current one. `entity_type` keeps the table usable for other slugged entities later.
export const slugHistory = sqliteTable(
  "slug_history",
  {
    entityType: text("entity_type").notNull(),
    entityId: integer("entity_id").notNull(),
    lang: text("lang").notNull(),
    slug: text("slug").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("slug_history_uq").on(t.entityType, t.lang, t.slug),
    index("slug_history_entity_idx").on(t.entityType, t.entityId),
  ],
)
