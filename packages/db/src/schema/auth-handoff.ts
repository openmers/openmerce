import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core"
import { createdAt } from "./columns"
import { users } from "./customer-auth"

// 08-kimlik-dogrulama §3: the mobile app hands the checkout WebView a 60 second, single use code
// instead of putting a token in the URL. Only the SHA-256 digest is stored; exchange is a
// conditional write (`used_at IS NULL`), so a code cannot be redeemed twice.
export const authHandoffs = sqliteTable(
  "auth_handoffs",
  {
    id: integer("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull(),
    expiresAt: integer("expires_at").notNull(),
    usedAt: integer("used_at"),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("auth_handoffs_hash_uq").on(t.tokenHash),
    index("auth_handoffs_user_idx").on(t.userId, t.usedAt),
    index("auth_handoffs_expires_idx").on(t.expiresAt),
  ],
)
