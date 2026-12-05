import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core"
import { adminUsers } from "./admin-auth"
import { createdAt } from "./columns"

// 08-kimlik-dogrulama §4: admin registration is invite only. The invite row carries only the
// SHA-256 digest; acceptance is a conditional write (`accepted_at IS NULL`), so one invite cannot
// be used twice. `accepted_at` is also set when a newer invite retires an unused one.
export const adminInvites = sqliteTable(
  "admin_invites",
  {
    id: integer("id").primaryKey(),
    adminUserId: integer("admin_user_id")
      .notNull()
      .references(() => adminUsers.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull(),
    expiresAt: integer("expires_at").notNull(),
    acceptedAt: integer("accepted_at"),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("admin_invites_hash_uq").on(t.tokenHash),
    // Listing/retiring the open invite of one admin; only one should stay unused.
    index("admin_invites_admin_user_idx").on(t.adminUserId, t.acceptedAt),
    index("admin_invites_expires_idx").on(t.expiresAt),
  ],
)
