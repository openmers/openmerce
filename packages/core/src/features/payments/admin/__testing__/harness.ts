import type Database from "better-sqlite3"
import { sqlitePlatform } from "../../../__testing__/sqlitePlatform"
import { loadChannels } from "../../../channels"
import type { PaymentMethodAdminCtx } from "../types"

export const NOW = 1_700_000_000_000

export type PaymentMethodHarness = {
  p: ReturnType<typeof sqlitePlatform>
  db: Database.Database
  ctx: PaymentMethodAdminCtx
  channelA: PaymentMethodAdminCtx["channel"]
  channelB: PaymentMethodAdminCtx["channel"]
}

function insertChannel(db: Database.Database, publicId: string, code: string): void {
  db.prepare(
    `INSERT INTO channels
       (public_id, code, default_currency, currencies, default_lang, langs, created_at, updated_at)
     VALUES (?, ?, 'USD', '["USD"]', 'en', '["en"]', ?, ?)`,
  ).run(publicId, code, NOW, NOW)
}

/** Two channels plus an admin `Ctx` for payment method writes (real SQLite + migrations). */
export async function paymentMethodHarness(db: Database.Database): Promise<PaymentMethodHarness> {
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
        permissions: new Set(["settings:read", "settings:write"]),
      },
      now: NOW,
      requestId: "req_pay_method",
    },
  }
}

export function paymentMethodId(db: Database.Database, code: string): number {
  return db.prepare("SELECT id FROM payment_methods WHERE code = ?").pluck().get(code) as number
}

/** A checkout reservation referencing the method: makes it "in use" for the delete guard. */
export function seedReservationReference(
  db: Database.Database,
  channelId: number,
  paymentMethodId: number,
): void {
  db.prepare(
    `INSERT INTO checkout_reservations
       (public_id, cart_id, channel_id, snapshot, payment_method_id, status, expires_at,
        created_at, updated_at)
     VALUES ('rsv_pay_method', 0, ?, '{}', ?, 'active', ?, ?, ?)`,
  ).run(channelId, paymentMethodId, NOW + 3_600_000, NOW, NOW)
}

export function count(db: Database.Database, table: string, where = "1 = 1"): number {
  return db.prepare(`SELECT count(*) FROM ${table} WHERE ${where}`).pluck().get() as number
}
