import type Database from "better-sqlite3"
import { sqlitePlatform } from "../../__testing__/sqlitePlatform"
import { loadChannels } from "../../channels"
import type { SeoAdminCtx } from "../types"

export const NOW = 1_700_000_000_000

export type SeoHarness = {
  p: ReturnType<typeof sqlitePlatform>
  db: Database.Database
  ctx: SeoAdminCtx
  channelB: SeoAdminCtx["channel"]
}

function insertChannel(db: Database.Database, publicId: string, code: string): void {
  db.prepare(
    `INSERT INTO channels
       (public_id, code, default_currency, currencies, default_lang, langs, created_at, updated_at)
     VALUES (?, ?, 'USD', '["USD"]', 'en', '["en"]', ?, ?)`,
  ).run(publicId, code, NOW, NOW)
}

/** Two channels plus an admin `Ctx` for redirect writes (real SQLite + migrations). */
export async function seoHarness(db: Database.Database): Promise<SeoHarness> {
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
      requestId: "req_seo",
    },
  }
}

export function count(db: Database.Database, table: string, where = "1 = 1"): number {
  return db.prepare(`SELECT count(*) FROM ${table} WHERE ${where}`).pluck().get() as number
}

export function targetOf(db: Database.Database, fromPath: string): string | undefined {
  return db.prepare("SELECT to_path FROM redirects WHERE from_path = ?").pluck().get(fromPath) as
    | string
    | undefined
}
