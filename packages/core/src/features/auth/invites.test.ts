import { captureLogs, openTestDb } from "@openmers/test-utils"
import type Database from "better-sqlite3"
import { afterEach, describe, expect, it } from "vitest"
import { sqlitePlatform } from "../__testing__/sqlitePlatform"
import { hashToken } from "../ids"
import {
  ADMIN_INVITE_EMAIL_EVENT,
  ADMIN_INVITE_TTL_MS,
  acceptAdminInvite,
  createAdminInvite,
  createInviteToken,
} from "./invites"

const NOW = 1_700_000_000_000
const EMAIL = "owner@example.com"

const closers: (() => void)[] = []
afterEach(() => {
  for (const close of closers.splice(0)) close()
})

function twoConnections() {
  const file = openTestDb({ file: true })
  closers.push(() => file.close())
  return [sqlitePlatform(file.connect()), sqlitePlatform(file.connect()), file.connect()] as const
}

const count = (conn: Database.Database, table: string) =>
  conn.prepare(`SELECT count(*) FROM ${table}`).pluck().get() as number

function lastInviteMail(conn: Database.Database) {
  const payload = conn
    .prepare("SELECT payload FROM outbox WHERE event = ? ORDER BY id DESC LIMIT 1")
    .pluck()
    .get(ADMIN_INVITE_EMAIL_EVENT) as string
  return JSON.parse(payload) as { token: string; email: string; url?: string }
}

function seedInvitedAdmin(conn: Database.Database, email = EMAIL): number {
  const row = conn
    .prepare(
      "INSERT INTO admin_users (public_id, name, email, status, created_at, updated_at) VALUES (?, ?, ?, 'invited', ?, ?)",
    )
    .run("adm_invited001", "Owner", email, NOW, NOW)
  return Number(row.lastInsertRowid)
}

describe("createAdminInvite", () => {
  it("stores digest only and queues one notify row without logging the token", async () => {
    const conn = openTestDb()
    const logs = captureLogs()
    const result = await createAdminInvite(
      sqlitePlatform(conn),
      { email: "  Owner@Example.com ", inviteUrl: "https://admin.test/invite" },
      NOW,
    )
    logs.restore()

    expect(result).toEqual({ ok: true, adminPublicId: expect.stringMatching(/^adm_/) })
    const mail = lastInviteMail(conn)
    expect(mail).toMatchObject({ email: EMAIL })
    expect(mail.url).toBe(`https://admin.test/invite#token=${encodeURIComponent(mail.token)}`)

    const row = conn.prepare("SELECT token_hash, expires_at FROM admin_invites").get() as {
      token_hash: string
      expires_at: number
    }
    expect(row.token_hash).toBe(await hashToken(mail.token))
    expect(row.token_hash).not.toBe(mail.token)
    expect(row.expires_at).toBe(NOW + ADMIN_INVITE_TTL_MS)
    expect(conn.prepare("SELECT status FROM admin_users WHERE email = ?").pluck().get(EMAIL)).toBe(
      "invited",
    )
    expect(logs.lines()).toEqual([])

    const outboxRow = conn
      .prepare("SELECT kind, status, priority FROM outbox WHERE event = ?")
      .get(ADMIN_INVITE_EMAIL_EVENT)
    expect(outboxRow).toEqual({ kind: "notify", status: "pending", priority: 0 })
  })

  it("never re-invites an active admin", async () => {
    const conn = openTestDb()
    const p = sqlitePlatform(conn)
    conn
      .prepare(
        "INSERT INTO admin_users (public_id, name, email, status, created_at, updated_at) VALUES (?, ?, ?, 'active', ?, ?)",
      )
      .run("adm_active0001", "Owner", EMAIL, NOW, NOW)

    expect(await createAdminInvite(p, { email: EMAIL }, NOW)).toEqual({
      ok: false,
      code: "ALREADY_ADMIN",
    })
    expect(count(conn, "admin_invites")).toBe(0)
    expect(count(conn, "outbox")).toBe(0)
  })

  it("a new invite retires the previous unused token", async () => {
    const conn = openTestDb()
    const p = sqlitePlatform(conn)
    seedInvitedAdmin(conn)

    await createAdminInvite(p, { email: EMAIL }, NOW)
    const first = lastInviteMail(conn).token
    await createAdminInvite(p, { email: EMAIL }, NOW + 1)
    const second = lastInviteMail(conn).token

    expect(await acceptAdminInvite(p, first, NOW + 2)).toEqual({
      ok: false,
      code: "INVALID_OR_EXPIRED",
    })
    expect(await acceptAdminInvite(p, second, NOW + 2)).toMatchObject({ ok: true, email: EMAIL })
  })
})

describe("acceptAdminInvite", () => {
  it("is single use and rejects expired or unknown tokens with the same result", async () => {
    const conn = openTestDb()
    const p = sqlitePlatform(conn)
    seedInvitedAdmin(conn)

    await createAdminInvite(p, { email: EMAIL, ttlMs: 1000 }, NOW)
    const token = lastInviteMail(conn).token

    expect(await acceptAdminInvite(p, token, NOW + 1000)).toEqual({
      ok: false,
      code: "INVALID_OR_EXPIRED",
    })
    expect(await acceptAdminInvite(p, token, NOW + 1001)).toEqual({
      ok: false,
      code: "INVALID_OR_EXPIRED",
    })
    expect(conn.prepare("SELECT accepted_at FROM admin_invites").pluck().get()).toBeNull()

    await createAdminInvite(p, { email: EMAIL }, NOW + 2000)
    const live = lastInviteMail(conn).token
    expect(await acceptAdminInvite(p, live, NOW + 2001)).toMatchObject({
      ok: true,
      email: EMAIL,
      adminPublicId: "adm_invited001",
    })
    expect(await acceptAdminInvite(p, live, NOW + 2002)).toEqual({
      ok: false,
      code: "INVALID_OR_EXPIRED",
    })
    expect(await acceptAdminInvite(p, "otk_unknown", NOW + 2002)).toEqual({
      ok: false,
      code: "INVALID_OR_EXPIRED",
    })
    expect(
      conn.prepare("SELECT accepted_at FROM admin_invites ORDER BY id DESC LIMIT 1").pluck().get(),
    ).toBe(NOW + 2001)
  })

  it("rejects an invite after the admin was suspended", async () => {
    const conn = openTestDb()
    const p = sqlitePlatform(conn)
    const id = seedInvitedAdmin(conn)
    await createAdminInvite(p, { email: EMAIL }, NOW)
    conn.prepare("UPDATE admin_users SET status = 'suspended' WHERE id = ?").run(id)

    expect(await acceptAdminInvite(p, lastInviteMail(conn).token, NOW + 1)).toEqual({
      ok: false,
      code: "INVALID_OR_EXPIRED",
    })
  })

  it("race: two concurrent accepts on one token, exactly one winner", async () => {
    const [a, b, conn] = twoConnections()
    seedInvitedAdmin(conn)
    await createAdminInvite(a, { email: EMAIL }, NOW)
    const token = lastInviteMail(conn).token

    const results = await Promise.all([
      acceptAdminInvite(a, token, NOW + 1),
      acceptAdminInvite(b, token, NOW + 1),
    ])
    expect(results.filter((r) => r.ok)).toHaveLength(1)
    expect(results.filter((r) => !r.ok)).toEqual([{ ok: false, code: "INVALID_OR_EXPIRED" }])
  })
})

describe("createInviteToken", () => {
  it("returns a prefixed secret, its digest and the requested expiry", async () => {
    const invite = await createInviteToken(NOW, 1000)
    expect(invite.token.startsWith("otk_")).toBe(true)
    expect(invite.tokenHash).toBe(await hashToken(invite.token))
    expect(invite.tokenHash).not.toBe(invite.token)
    expect(invite.expiresAt).toBe(NOW + 1000)
  })
})
