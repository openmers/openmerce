import { openTestDb } from "@openmers/test-utils"
import type Database from "better-sqlite3"
import { afterEach, describe, expect, it } from "vitest"
import { sqlitePlatform } from "../__testing__/sqlitePlatform"
import { hashToken } from "../ids"
import { exchangeHandoff, HANDOFF_TTL_MS, issueHandoff } from "./handoff"

const NOW = 1_700_000_000_000

const closers: (() => void)[] = []
afterEach(() => {
  for (const close of closers.splice(0)) close()
})

function twoConnections() {
  const file = openTestDb({ file: true })
  closers.push(() => file.close())
  return [sqlitePlatform(file.connect()), sqlitePlatform(file.connect()), file.connect()] as const
}

function seedUser(conn: Database.Database, email = "ada@example.com"): number {
  const row = conn
    .prepare("INSERT INTO users (name, email, created_at, updated_at) VALUES (?, ?, ?, ?)")
    .run("Ada", email, NOW, NOW)
  return Number(row.lastInsertRowid)
}

describe("issueHandoff", () => {
  it("stores only the digest and returns the plain code once", async () => {
    const conn = openTestDb()
    const p = sqlitePlatform(conn)
    const userId = seedUser(conn)

    const issued = await issueHandoff(p, { userId }, NOW)
    expect(issued.expiresAt).toBe(NOW + HANDOFF_TTL_MS)

    const [row] = conn.prepare("SELECT token_hash, expires_at FROM auth_handoffs").all() as {
      token_hash: string
      expires_at: number
    }[]
    expect(row?.token_hash).toBe(await hashToken(issued.token))
    expect(row?.token_hash).not.toBe(issued.token)
    expect(row?.expires_at).toBe(NOW + HANDOFF_TTL_MS)
    expect(
      conn
        .prepare("SELECT count(*) FROM auth_handoffs WHERE token_hash = ?")
        .pluck()
        .get(issued.token),
    ).toBe(0)
  })

  it("a new code retires the previous unused one", async () => {
    const conn = openTestDb()
    const p = sqlitePlatform(conn)
    const userId = seedUser(conn)

    const first = await issueHandoff(p, { userId }, NOW)
    const second = await issueHandoff(p, { userId }, NOW + 1)

    expect(await exchangeHandoff(p, first.token, NOW + 2)).toEqual({
      ok: false,
      code: "INVALID_OR_EXPIRED",
    })
    expect(await exchangeHandoff(p, second.token, NOW + 2)).toEqual({ ok: true, userId })
  })
})

describe("exchangeHandoff", () => {
  it("is single use and rejects expired or unknown codes with the same result", async () => {
    const conn = openTestDb()
    const p = sqlitePlatform(conn)
    const userId = seedUser(conn)

    const short = await issueHandoff(p, { userId, ttlMs: 1000 }, NOW)
    expect(await exchangeHandoff(p, short.token, NOW + 1000)).toEqual({
      ok: false,
      code: "INVALID_OR_EXPIRED",
    })
    expect(await exchangeHandoff(p, short.token, NOW + 1001)).toEqual({
      ok: false,
      code: "INVALID_OR_EXPIRED",
    })

    const live = await issueHandoff(p, { userId }, NOW + 2000)
    expect(await exchangeHandoff(p, live.token, NOW + 2001)).toEqual({ ok: true, userId })
    expect(await exchangeHandoff(p, live.token, NOW + 2002)).toEqual({
      ok: false,
      code: "INVALID_OR_EXPIRED",
    })
    expect(await exchangeHandoff(p, "otk_unknown", NOW + 2002)).toEqual({
      ok: false,
      code: "INVALID_OR_EXPIRED",
    })
  })

  it("race: two concurrent exchanges on one code, exactly one winner", async () => {
    const [a, b, conn] = twoConnections()
    const userId = seedUser(conn)
    const { token } = await issueHandoff(a, { userId }, NOW)

    const results = await Promise.all([
      exchangeHandoff(a, token, NOW + 1),
      exchangeHandoff(b, token, NOW + 1),
    ])
    expect(results.filter((r) => r.ok)).toHaveLength(1)
    expect(results.filter((r) => !r.ok)).toEqual([{ ok: false, code: "INVALID_OR_EXPIRED" }])
  })
})
