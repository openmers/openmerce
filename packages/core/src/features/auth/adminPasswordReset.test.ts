import { describeOnTargets } from "@openmers/test-utils"
import type Database from "better-sqlite3"
import { expect, it } from "vitest"
import { sqlitePlatform } from "../__testing__/sqlitePlatform"
import {
  ADMIN_PASSWORD_RESET_EMAIL_EVENT,
  ADMIN_PASSWORD_RESET_MAX_PER_WINDOW,
  consumeAdminPasswordReset,
  requestAdminPasswordReset,
} from "./adminPasswordReset"

const NOW = 1_700_000_000_000
const EMAIL = "ada@example.com"
const HOUR = 60 * 60 * 1000

function seedAdmin(conn: Database.Database, status = "active", email = EMAIL): number {
  return Number(
    conn
      .prepare(
        "INSERT INTO admin_users (public_id, name, email, status, created_at, updated_at) VALUES (?, 'Ada', ?, ?, ?, ?)",
      )
      .run(`adm_${email.split("@")[0]}`, email, status, NOW, NOW).lastInsertRowid,
  )
}

const count = (conn: Database.Database, table: string) =>
  conn.prepare(`SELECT count(*) FROM ${table}`).pluck().get() as number

function lastToken(conn: Database.Database): string {
  const payload = conn
    .prepare("SELECT payload FROM outbox WHERE event = ? ORDER BY id DESC LIMIT 1")
    .pluck()
    .get(ADMIN_PASSWORD_RESET_EMAIL_EVENT) as string
  return (JSON.parse(payload) as { token: string }).token
}

describeOnTargets("admin password reset request", (getDb) => {
  it("mails at most three links per email per hour and answers neutrally after that", async () => {
    const p = sqlitePlatform(getDb())
    const conn = getDb()
    seedAdmin(conn)

    for (let i = 0; i < ADMIN_PASSWORD_RESET_MAX_PER_WINDOW; i += 1) {
      expect(await requestAdminPasswordReset(p, { email: EMAIL }, NOW + i)).toEqual({ ok: true })
    }
    expect(count(conn, "outbox")).toBe(ADMIN_PASSWORD_RESET_MAX_PER_WINDOW)
    expect(count(conn, "admin_invites")).toBe(ADMIN_PASSWORD_RESET_MAX_PER_WINDOW)

    // Exceeding the budget keeps the neutral answer but sends nothing and writes no token.
    expect(await requestAdminPasswordReset(p, { email: EMAIL }, NOW + 10)).toEqual({ ok: true })
    expect(count(conn, "outbox")).toBe(ADMIN_PASSWORD_RESET_MAX_PER_WINDOW)
    expect(count(conn, "admin_invites")).toBe(ADMIN_PASSWORD_RESET_MAX_PER_WINDOW)
  })

  it("allows a fresh mail once the rolling hour has passed", async () => {
    const p = sqlitePlatform(getDb())
    const conn = getDb()
    seedAdmin(conn)

    for (let i = 0; i < ADMIN_PASSWORD_RESET_MAX_PER_WINDOW; i += 1) {
      await requestAdminPasswordReset(p, { email: EMAIL }, NOW + i)
    }
    expect(await requestAdminPasswordReset(p, { email: EMAIL }, NOW + HOUR + 1)).toEqual({
      ok: true,
    })
    expect(count(conn, "outbox")).toBe(ADMIN_PASSWORD_RESET_MAX_PER_WINDOW + 1)
  })

  it("counts the budget per admin, not globally", async () => {
    const p = sqlitePlatform(getDb())
    const conn = getDb()
    seedAdmin(conn, "active", "a@example.com")
    seedAdmin(conn, "active", "b@example.com")

    for (let i = 0; i < ADMIN_PASSWORD_RESET_MAX_PER_WINDOW; i += 1) {
      await requestAdminPasswordReset(p, { email: "a@example.com" }, NOW + i)
    }
    await requestAdminPasswordReset(p, { email: "b@example.com" }, NOW + 5)
    expect(count(conn, "outbox")).toBe(ADMIN_PASSWORD_RESET_MAX_PER_WINDOW + 1)
  })

  it("answers the same for unknown, invited and suspended accounts and writes nothing", async () => {
    const p = sqlitePlatform(getDb())
    const conn = getDb()
    seedAdmin(conn, "invited", "invited@example.com")
    seedAdmin(conn, "suspended", "suspended@example.com")

    for (const email of ["nobody@example.com", "invited@example.com", "suspended@example.com"]) {
      expect(await requestAdminPasswordReset(p, { email }, NOW)).toEqual({ ok: true })
    }
    expect(count(conn, "outbox")).toBe(0)
    expect(count(conn, "admin_invites")).toBe(0)
  })

  it("never redeems a token for a non-active admin", async () => {
    const p = sqlitePlatform(getDb())
    const conn = getDb()
    seedAdmin(conn, "active")
    await requestAdminPasswordReset(p, { email: EMAIL }, NOW)
    const token = lastToken(conn)

    expect(await consumeAdminPasswordReset(p, token, NOW + 1)).toMatchObject({ ok: true })

    // A second token for a suspended admin is rejected by the status check in the consume update.
    await requestAdminPasswordReset(p, { email: EMAIL }, NOW + 100)
    const suspended = lastToken(conn)
    conn.prepare("UPDATE admin_users SET status = 'suspended'").run()
    expect(await consumeAdminPasswordReset(p, suspended, NOW + 101)).toEqual({
      ok: false,
      code: "INVALID_OR_EXPIRED",
    })
  })
})
