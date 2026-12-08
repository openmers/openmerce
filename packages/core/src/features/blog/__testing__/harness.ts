import type Database from "better-sqlite3"
import { sqlitePlatform } from "../../__testing__/sqlitePlatform"
import { loadChannels } from "../../channels"
import type { PostAdminCtx } from "../types"

export const NOW = 1_700_000_000_000

export type BlogHarness = {
  p: ReturnType<typeof sqlitePlatform>
  db: Database.Database
  ctx: PostAdminCtx
  channelA: PostAdminCtx["channel"]
  channelB: PostAdminCtx["channel"]
}

function insertChannel(db: Database.Database, publicId: string, code: string, isDefault: number) {
  db.prepare(
    `INSERT INTO channels
       (public_id, code, is_default, default_currency, currencies, default_lang, langs, created_at, updated_at)
     VALUES (?, ?, ?, 'USD', '["USD"]', 'en', '["en"]', ?, ?)`,
  ).run(publicId, code, isDefault, NOW, NOW)
}

/** Two channels (A is default) plus an admin `Ctx` for blog writes (real SQLite + migrations). */
export async function blogHarness(db: Database.Database): Promise<BlogHarness> {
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
        permissions: new Set(["pages:read", "pages:write"]),
      },
      now: NOW,
      requestId: "req_post",
      lang: "en",
    },
  }
}

export function count(db: Database.Database, table: string, where = "1 = 1"): number {
  return Number(db.prepare(`SELECT count(*) FROM ${table} WHERE ${where}`).pluck().get() ?? 0)
}
