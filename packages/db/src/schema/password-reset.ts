import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core"
import { createdAt } from "./columns"
import { users } from "./customer-auth"

// 08-kimlik-dogrulama §2: password reset tokens are short lived and single use; only the SHA-256
// digest is stored. Kept apart from the driver-managed `auth_verifications` table: reset consumption
// must be an atomic conditional write (`used_at IS NULL`), not a delete decided after a read.
export const passwordResetTokens = sqliteTable(
  "password_reset_tokens",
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
    uniqueIndex("password_reset_tokens_hash_uq").on(t.tokenHash),
    // Listing/invalidating a user's open tokens; only one should stay unused.
    index("password_reset_tokens_user_idx").on(t.userId, t.usedAt),
    index("password_reset_tokens_expires_idx").on(t.expiresAt),
  ],
)
