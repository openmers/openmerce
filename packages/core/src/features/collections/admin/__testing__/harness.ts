import type Database from "better-sqlite3"
import { sqlitePlatform } from "../../../__testing__/sqlitePlatform"
import { loadChannels } from "../../../channels"
import type { CollectionAdminCtx } from "../types"

export const NOW = 1_700_000_000_000

export type CollectionHarness = {
  p: ReturnType<typeof sqlitePlatform>
  db: Database.Database
  ctx: CollectionAdminCtx
  channelA: CollectionAdminCtx["channel"]
  channelB: CollectionAdminCtx["channel"]
}

function insertChannel(db: Database.Database, publicId: string, code: string, isDefault: number) {
  db.prepare(
    `INSERT INTO channels
       (public_id, code, is_default, default_currency, currencies, default_lang, langs, created_at, updated_at)
     VALUES (?, ?, ?, 'USD', '["USD"]', 'en', '["en"]', ?, ?)`,
  ).run(publicId, code, isDefault, NOW, NOW)
}

/** Two channels (A is default) plus an admin `Ctx` for collection writes (real SQLite + migrations). */
export async function collectionHarness(db: Database.Database): Promise<CollectionHarness> {
  insertChannel(db, "chn_main", "main", 1)
  insertChannel(db, "chn_second", "second", 0)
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
        permissions: new Set(["products:read", "products:write", "products:delete"]),
      },
      now: NOW,
      requestId: "req_collection",
      lang: "en",
    },
  }
}

/** An active product with two variants on the given channel. */
export function seedProduct(
  db: Database.Database,
  publicId: string,
  channelPublicId = "chn_main",
): { productId: number; variantIds: number[] } {
  db.prepare(
    "INSERT OR IGNORE INTO tax_categories (code, name, created_at, updated_at) VALUES ('standard','Standard',?,?)",
  ).run(NOW, NOW)
  const taxId = db.prepare("SELECT id FROM tax_categories WHERE code = 'standard'").pluck().get()
  const productId = Number(
    db
      .prepare(
        "INSERT INTO products (public_id, status, created_at, updated_at) VALUES (?, 'active', ?, ?)",
      )
      .run(publicId, NOW, NOW).lastInsertRowid,
  )
  const channelId = db
    .prepare("SELECT id FROM channels WHERE public_id = ?")
    .pluck()
    .get(channelPublicId) as number
  db.prepare(
    "INSERT INTO product_channels (product_id, channel_id, created_at) VALUES (?, ?, ?)",
  ).run(productId, channelId, NOW)
  const variantIds: number[] = []
  for (const suffix of ["a", "b"]) {
    variantIds.push(
      Number(
        db
          .prepare(
            `INSERT INTO product_variants (public_id, product_id, sku, tax_category_id, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?)`,
          )
          .run(`${publicId}_${suffix}`, productId, `${publicId}-${suffix}`, taxId, NOW, NOW)
          .lastInsertRowid,
      ),
    )
  }
  return { productId, variantIds }
}

export function count(db: Database.Database, table: string, where = "1 = 1"): number {
  return db.prepare(`SELECT count(*) FROM ${table} WHERE ${where}`).pluck().get() as number
}

export function collectionId(db: Database.Database, publicId: string): number {
  return db
    .prepare("SELECT id FROM collections WHERE public_id = ?")
    .pluck()
    .get(publicId) as number
}
