import type Database from "better-sqlite3"
import { sqlitePlatform } from "../../../__testing__/sqlitePlatform"
import { loadChannels } from "../../../channels"
import type { ShippingMethodAdminCtx } from "../types"

export const NOW = 1_700_000_000_000

export type ShippingMethodHarness = {
  p: ReturnType<typeof sqlitePlatform>
  db: Database.Database
  ctx: ShippingMethodAdminCtx
  channelA: ShippingMethodAdminCtx["channel"]
  channelB: ShippingMethodAdminCtx["channel"]
  taxCategoryId: number
}

function insertChannel(db: Database.Database, publicId: string, code: string): void {
  db.prepare(
    `INSERT INTO channels
       (public_id, code, default_currency, currencies, default_lang, langs, created_at, updated_at)
     VALUES (?, ?, 'USD', '["USD"]', 'en', '["en"]', ?, ?)`,
  ).run(publicId, code, NOW, NOW)
}

/** Two channels, a `standard` tax category and an admin `Ctx` (real SQLite + migrations). */
export async function shippingMethodHarness(db: Database.Database): Promise<ShippingMethodHarness> {
  insertChannel(db, "chn_main", "main")
  insertChannel(db, "chn_second", "second")
  const taxCategoryId = Number(
    db
      .prepare(
        `INSERT INTO tax_categories (code, name, created_at, updated_at)
         VALUES ('standard', 'Standard', ?, ?)`,
      )
      .run(NOW, NOW).lastInsertRowid,
  )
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
    taxCategoryId,
    ctx: {
      platform: p,
      channel: channelA,
      actor: {
        type: "admin",
        id: 1,
        permissions: new Set(["settings:read", "settings:write"]),
      },
      now: NOW,
      requestId: "req_ship",
    },
  }
}

export function shippingMethodId(db: Database.Database, publicId: string): number {
  return db
    .prepare("SELECT id FROM shipping_methods WHERE public_id = ?")
    .pluck()
    .get(publicId) as number
}

/** A cart that references the method: makes it "in use" for the delete guard. */
export function seedCartReference(
  db: Database.Database,
  channelId: number,
  shippingMethodId: number,
): void {
  db.prepare(
    `INSERT INTO carts (public_id, channel_id, currency, expires_at, shipping_method_id, created_at, updated_at)
     VALUES ('cart_admin_test', ?, 'USD', ?, ?, ?, ?)`,
  ).run(channelId, NOW + 3_600_000, shippingMethodId, NOW, NOW)
}

export function count(db: Database.Database, table: string, where?: string): number {
  const sql = `SELECT count(*) FROM ${table}${where ? ` WHERE ${where}` : ""}`
  return Number(db.prepare(sql).pluck().get())
}
