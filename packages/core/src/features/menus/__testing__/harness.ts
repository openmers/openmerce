import type Database from "better-sqlite3"
import { sqlitePlatform } from "../../__testing__/sqlitePlatform"
import { loadChannels } from "../../channels"
import type { MenuAdminCtx } from "../types"

export const NOW = 1_700_000_000_000

export type MenuHarness = {
  p: ReturnType<typeof sqlitePlatform>
  db: Database.Database
  ctx: MenuAdminCtx
  ctxB: MenuAdminCtx
  channelA: MenuAdminCtx["channel"]
  channelB: MenuAdminCtx["channel"]
}

function insertChannel(db: Database.Database, publicId: string, code: string, isDefault: number) {
  db.prepare(
    `INSERT INTO channels
       (public_id, code, is_default, default_currency, currencies, default_lang, langs, created_at, updated_at)
     VALUES (?, ?, ?, 'USD', '["USD"]', 'en', '["en"]', ?, ?)`,
  ).run(publicId, code, isDefault, NOW, NOW)
}

/** Two channels (A is default) plus an admin `Ctx` for menu writes (real SQLite + migrations). */
export async function menuHarness(db: Database.Database): Promise<MenuHarness> {
  insertChannel(db, "chn_main", "main", 1)
  insertChannel(db, "chn_second", "second", 0)
  const p = sqlitePlatform(db)
  const loaded = await loadChannels(p)
  const channelA = loaded.find((channel) => channel.publicId === "chn_main")
  const channelB = loaded.find((channel) => channel.publicId === "chn_second")
  if (!channelA || !channelB) throw new Error("seed channels failed")
  const ctx: MenuAdminCtx = {
    platform: p,
    channel: channelA,
    actor: { type: "admin", id: 1, permissions: new Set(["pages:read", "pages:write"]) },
    now: NOW,
    requestId: "req_menu",
    lang: "en",
  }
  return { p, db, ctx, ctxB: { ...ctx, channel: channelB }, channelA, channelB }
}

export function count(db: Database.Database, table: string, where = "1 = 1"): number {
  return Number(db.prepare(`SELECT count(*) FROM ${table} WHERE ${where}`).pluck().get() ?? 0)
}

/** Seeds a target row for one of the four public-id linked tables. */
export function seedTarget(
  db: Database.Database,
  table: "collections" | "products" | "pages" | "posts",
  publicId: string,
  deletedAt: number | null = null,
): void {
  if (table === "collections") {
    db.prepare(
      "INSERT INTO collections (public_id, position, deleted_at, created_at, updated_at) VALUES (?, 0, ?, ?, ?)",
    ).run(publicId, deletedAt, NOW, NOW)
    return
  }
  db.prepare(
    `INSERT INTO ${table} (public_id, deleted_at, created_at, updated_at) VALUES (?, ?, ?, ?)`,
  ).run(publicId, deletedAt, NOW, NOW)
}
