import type Database from "better-sqlite3"
import { sqlitePlatform } from "../../../__testing__/sqlitePlatform"
import { loadChannels } from "../../../channels"
import type { FacetAdminCtx } from "../types"

export const NOW = 1_700_000_000_000

export type FacetHarness = {
  p: ReturnType<typeof sqlitePlatform>
  db: Database.Database
  ctx: FacetAdminCtx
  channelA: FacetAdminCtx["channel"]
  channelB: FacetAdminCtx["channel"]
}

function insertChannel(db: Database.Database, publicId: string, code: string): void {
  db.prepare(
    `INSERT INTO channels
       (public_id, code, default_currency, currencies, default_lang, langs, created_at, updated_at)
     VALUES (?, ?, 'USD', '["USD"]', 'en', '["en"]', ?, ?)`,
  ).run(publicId, code, NOW, NOW)
}

/** Two channels plus an admin `Ctx` for facet writes (real SQLite + migrations). */
export async function facetHarness(db: Database.Database): Promise<FacetHarness> {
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
        permissions: new Set(["products:read", "products:write"]),
      },
      now: NOW,
      requestId: "req_facet",
    },
  }
}

export function facetId(db: Database.Database, code: string): number {
  return db.prepare("SELECT id FROM facets WHERE code = ?").pluck().get(code) as number
}

export function facetValueId(db: Database.Database, facetCode: string, code: string): number {
  return db
    .prepare(
      `SELECT fv.id FROM facet_values fv JOIN facets f ON f.id = fv.facet_id
       WHERE f.code = ? AND fv.code = ?`,
    )
    .pluck()
    .get(facetCode, code) as number
}

/** An active product linked to the facet value at product level. */
export function seedProductLink(
  db: Database.Database,
  publicId: string,
  facetValueId: number,
): void {
  const productId = Number(
    db
      .prepare(
        `INSERT INTO products (public_id, status, created_at, updated_at)
         VALUES (?, 'active', ?, ?)`,
      )
      .run(publicId, NOW, NOW).lastInsertRowid,
  )
  db.prepare(
    "INSERT INTO product_facet_values (product_id, facet_value_id, created_at) VALUES (?, ?, ?)",
  ).run(productId, facetValueId, NOW)
}

export function count(db: Database.Database, table: string, where = "1 = 1"): number {
  return db.prepare(`SELECT count(*) FROM ${table} WHERE ${where}`).pluck().get() as number
}
