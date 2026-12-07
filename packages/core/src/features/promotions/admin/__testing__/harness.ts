import type Database from "better-sqlite3"
import { sqlitePlatform } from "../../../__testing__/sqlitePlatform"
import { loadChannels } from "../../../channels"
import type { PromotionAdminCtx } from "../types"

export const NOW = 1_700_000_000_000

export type PromotionHarness = {
  p: ReturnType<typeof sqlitePlatform>
  db: Database.Database
  ctx: PromotionAdminCtx
  channelA: PromotionAdminCtx["channel"]
  channelB: PromotionAdminCtx["channel"]
}

function insertChannel(db: Database.Database, publicId: string, code: string): void {
  db.prepare(
    `INSERT INTO channels
       (public_id, code, default_currency, currencies, default_lang, langs, created_at, updated_at)
     VALUES (?, ?, 'USD', '["USD"]', 'en', '["en"]', ?, ?)`,
  ).run(publicId, code, NOW, NOW)
}

/** Two channels plus an admin `Ctx` for promotion writes (real SQLite + migrations). */
export async function promoHarness(db: Database.Database): Promise<PromotionHarness> {
  insertChannel(db, "chn_main", "main")
  insertChannel(db, "chn_second", "second")
  const p = sqlitePlatform(db)
  const loaded = await loadChannels(p)
  const channelA = loaded.find((channel) => channel.publicId === "chn_main")
  const channelB = loaded.find((channel) => channel.publicId === "chn_second")
  if (!channelA || !channelB) throw new Error("seed channels failed")
  return {
    p,
    db,
    channelA,
    channelB,
    ctx: {
      platform: p,
      channel: channelA,
      actor: {
        type: "admin",
        id: 1,
        permissions: new Set(["promotions:read", "promotions:write"]),
      },
      now: NOW,
      requestId: "req_promo",
    },
  }
}

export function promotionId(db: Database.Database, publicId: string): number {
  return db.prepare("SELECT id FROM promotions WHERE public_id = ?").pluck().get(publicId) as number
}

/** A reservation plus a usage row: makes the promotion "in use" for the delete guard. */
export function seedUsage(db: Database.Database, promotion: number): void {
  const paymentMethod = Number(
    db
      .prepare(
        `INSERT INTO payment_methods (code, name, position, handler_code, created_at, updated_at)
         VALUES ('manual', 'Manual', 0, 'manual', ?, ?)`,
      )
      .run(NOW, NOW).lastInsertRowid,
  )
  const reservation = Number(
    db
      .prepare(
        `INSERT INTO checkout_reservations
           (public_id, cart_id, channel_id, snapshot, payment_method_id, status, expires_at,
            created_at, updated_at)
         VALUES ('rsv_admin_test', 0, 1, '{}', ?, 'active', ?, ?, ?)`,
      )
      .run(paymentMethod, NOW + 3_600_000, NOW, NOW).lastInsertRowid,
  )
  db.prepare(
    `INSERT INTO promotion_usage (promotion_id, customer_id, reservation_id, created_at)
     VALUES (?, NULL, ?, ?)`,
  ).run(promotion, reservation, NOW)
}

export function count(db: Database.Database, table: string, where = "1 = 1"): number {
  return db.prepare(`SELECT count(*) FROM ${table} WHERE ${where}`).pluck().get() as number
}
