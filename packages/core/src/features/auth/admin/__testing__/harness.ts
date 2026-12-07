import { createAdminUser } from "@openmers/test-utils"
import type Database from "better-sqlite3"
import { sqlitePlatform } from "../../../__testing__/sqlitePlatform"
import type { RoleAssignment } from "../../permissions/resolvePermissions"
import { loadAdminActor } from "../../session/loadAdminActor"
import { createFirstAdmin } from "../../setup/createFirstAdmin"
import type { AdminAccessCtx } from "../types"

export const NOW = 1_700_000_000_000

function insertChannel(db: Database.Database, publicId: string, code: string): number {
  return Number(
    db
      .prepare(
        `INSERT INTO channels
           (public_id, code, default_currency, currencies, default_lang, langs, created_at, updated_at)
         VALUES (?, ?, 'USD', '["USD"]', 'en', '["en"]', ?, ?)`,
      )
      .run(publicId, code, NOW, NOW).lastInsertRowid,
  )
}

/** Real SQLite: a SuperAdmin owner (id 1, all channels) and two channels. */
export async function accessHarness(db: Database.Database) {
  const p = sqlitePlatform(db)
  await createFirstAdmin(p, { name: "Owner", email: "owner@example.com", passwordHash: "x" }, NOW)
  const main = insertChannel(db, "chn_main", "main")
  const second = insertChannel(db, "chn_second", "second")
  const ctxFor = (id: number, assignments: RoleAssignment[]): AdminAccessCtx => ({
    platform: p,
    actor: { id, assignments },
    now: NOW,
    requestId: "req_access",
  })
  const owner = ctxFor(1, [{ roleCode: "SuperAdmin", channelId: null, permissions: [] }])

  /** A seeded admin holding one role (`code`) with `permissions` in `channelId` (`null` = all). */
  const seedAdmin = async (
    email: string,
    role?: { code: string; permissions: string[]; channelId: number | null },
  ) => {
    const admin = await createAdminUser(db, { email, role, now: NOW })
    const assignments: RoleAssignment[] = role
      ? [{ roleCode: role.code, channelId: role.channelId, permissions: role.permissions }]
      : []
    return { ...admin, ctx: ctxFor(admin.id, assignments) }
  }

  const sessionVersion = (id: number) =>
    db.prepare("SELECT session_version FROM admin_users WHERE id = ?").pluck().get(id) as number
  const count = (table: string, where = "1 = 1") =>
    db.prepare(`SELECT count(*) FROM ${table} WHERE ${where}`).pluck().get() as number
  const actorOf = (id: number, channelId: number) =>
    loadAdminActor(p, { adminUserId: id, sessionVersion: sessionVersion(id), channelId })

  return { p, db, main, second, owner, ctxFor, seedAdmin, sessionVersion, count, actorOf }
}
