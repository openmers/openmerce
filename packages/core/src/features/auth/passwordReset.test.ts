import { passwordResetTokens } from "@openmers/db"
import { assertNoFullScan, describeOnTargets, openTestDb } from "@openmers/test-utils"
import type Database from "better-sqlite3"
import { and, eq, isNull } from "drizzle-orm"
import { afterEach, describe, expect, it } from "vitest"
import { sqlitePlatform } from "../__testing__/sqlitePlatform"
import { hashToken } from "../ids"
import {
  consumePasswordResetToken,
  PASSWORD_RESET_EMAIL_EVENT,
  requestPasswordReset,
} from "./passwordReset"

const NOW = 1_700_000_000_000
const EMAIL = "ada@example.com"

function seedUser(conn: Database.Database, email = EMAIL): number {
  const row = conn
    .prepare("INSERT INTO users (name, email, created_at, updated_at) VALUES (?, ?, ?, ?)")
    .run("Ada", email, NOW, NOW)
  return Number(row.lastInsertRowid)
}

function lastReset(conn: Database.Database) {
  const payload = conn
    .prepare("SELECT payload FROM outbox WHERE event = ? ORDER BY id DESC LIMIT 1")
    .pluck()
    .get(PASSWORD_RESET_EMAIL_EVENT) as string
  return JSON.parse(payload) as { token: string; email: string; userId: number; url?: string }
}

const count = (conn: Database.Database, table: string) =>
  conn.prepare(`SELECT count(*) FROM ${table}`).pluck().get() as number

const closers: (() => void)[] = []
afterEach(() => {
  for (const close of closers.splice(0)) close()
})

function twoConnections() {
  const file = openTestDb({ file: true })
  closers.push(() => file.close())
  return [sqlitePlatform(file.connect()), sqlitePlatform(file.connect()), file.connect()] as const
}

describeOnTargets("password reset request", (getDb) => {
  it("stores only the digest and writes one notify row to the outbox", async () => {
    const p = sqlitePlatform(getDb())
    const conn = getDb()
    const userId = seedUser(conn)

    expect(
      await requestPasswordReset(
        p,
        { email: "  Ada@Example.com ", resetUrl: "https://shop.test/reset" },
        NOW,
      ),
    ).toEqual({ ok: true })

    const mail = lastReset(conn)
    expect(mail).toMatchObject({ userId, email: EMAIL })
    expect(mail.url).toBe(`https://shop.test/reset?token=${encodeURIComponent(mail.token)}`)

    const hash = conn.prepare("SELECT token_hash FROM password_reset_tokens").pluck().get()
    expect(hash).toBe(await hashToken(mail.token))
    expect(hash).not.toBe(mail.token)

    const outboxRow = conn
      .prepare("SELECT kind, status, priority FROM outbox WHERE event = ?")
      .get(PASSWORD_RESET_EMAIL_EVENT)
    expect(outboxRow).toEqual({ kind: "notify", status: "pending", priority: 0 })
  })

  it("a missing account returns the same response and writes nothing", async () => {
    const p = sqlitePlatform(getDb())
    seedUser(getDb())

    const result = await requestPasswordReset(p, { email: "nobody@example.com" }, NOW)
    expect(result).toEqual({ ok: true })
    expect(count(getDb(), "password_reset_tokens")).toBe(0)
    expect(count(getDb(), "outbox")).toBe(0)
  })

  it("a new request retires the previous unused token", async () => {
    const p = sqlitePlatform(getDb())
    seedUser(getDb())

    await requestPasswordReset(p, { email: EMAIL }, NOW)
    const first = lastReset(getDb()).token
    await requestPasswordReset(p, { email: EMAIL }, NOW + 1)
    const second = lastReset(getDb()).token

    expect(await consumePasswordResetToken(p, first, NOW + 2)).toEqual({
      ok: false,
      code: "INVALID_OR_EXPIRED",
    })
    expect(await consumePasswordResetToken(p, second, NOW + 2)).toEqual({
      ok: true,
      userId: 1,
    })
  })

  it("the digest lookup uses the unique index", () => {
    const p = sqlitePlatform(getDb())
    const query = p.db
      .select({ id: passwordResetTokens.id })
      .from(passwordResetTokens)
      .where(and(eq(passwordResetTokens.tokenHash, "h"), isNull(passwordResetTokens.usedAt)))
      .toSQL()
    assertNoFullScan(getDb(), query)
  })
})

describe("password reset consumption", () => {
  it("is single use and rejects expired or unknown tokens", async () => {
    const file = openTestDb({ file: true })
    closers.push(() => file.close())
    const conn = file.connect()
    const p = sqlitePlatform(conn)
    seedUser(conn)

    await requestPasswordReset(p, { email: EMAIL, ttlMs: 1000 }, NOW)
    const token = lastReset(conn).token

    expect(await consumePasswordResetToken(p, token, NOW + 1001)).toEqual({
      ok: false,
      code: "INVALID_OR_EXPIRED",
    })
    expect(conn.prepare("SELECT used_at FROM password_reset_tokens").pluck().get()).toBeNull()

    await requestPasswordReset(p, { email: EMAIL }, NOW + 2000)
    const live = lastReset(conn).token
    expect(await consumePasswordResetToken(p, live, NOW + 2001)).toEqual({
      ok: true,
      userId: 1,
    })
    expect(await consumePasswordResetToken(p, live, NOW + 2002)).toEqual({
      ok: false,
      code: "INVALID_OR_EXPIRED",
    })
    expect(await consumePasswordResetToken(p, "otk_unknown", NOW + 2002)).toEqual({
      ok: false,
      code: "INVALID_OR_EXPIRED",
    })
    expect(
      conn
        .prepare("SELECT used_at FROM password_reset_tokens ORDER BY id DESC LIMIT 1")
        .pluck()
        .get(),
    ).toBe(NOW + 2001)
  })

  it("race: two concurrent consumers on one token, exactly one winner", async () => {
    const [a, b, conn] = twoConnections()
    seedUser(conn)
    await requestPasswordReset(a, { email: EMAIL }, NOW)
    const token = lastReset(conn).token

    const results = await Promise.all([
      consumePasswordResetToken(a, token, NOW + 1),
      consumePasswordResetToken(b, token, NOW + 1),
    ])
    expect(results.filter((r) => r.ok)).toHaveLength(1)
    expect(results.filter((r) => !r.ok)).toEqual([{ ok: false, code: "INVALID_OR_EXPIRED" }])
  })
})
