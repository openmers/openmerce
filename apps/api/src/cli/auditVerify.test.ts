import { auditRowHash, auditStatement } from "@openmers/core"
import * as schema from "@openmers/db"
import { auditLog } from "@openmers/db"
import { openTestDb } from "@openmers/test-utils"
import type Database from "better-sqlite3"
import { asc, eq } from "drizzle-orm"
import { type BetterSQLite3Database, drizzle } from "drizzle-orm/better-sqlite3"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { parseAuditVerifyArgs, runAuditVerify } from "./auditVerify"

const NOW = 1_700_000_000_000

let conn: Database.Database
let db: BetterSQLite3Database<typeof schema>

beforeEach(() => {
  conn = openTestDb()
  db = drizzle(conn, { schema })
})

afterEach(() => {
  conn.close()
})

async function sealedChain(count = 3): Promise<void> {
  for (let i = 0; i < count; i += 1) {
    const statement = auditStatement(
      db,
      {
        publicId: `aud_${i + 1}`,
        actor: { type: "system" },
        action: `settings:write:${i + 1}`,
      },
      NOW + i,
    )
    conn.prepare(statement.sql).run(...statement.params)
  }

  const rows = await db.select().from(auditLog).orderBy(asc(auditLog.seq))
  let prevHash: string | null = null
  for (const row of rows) {
    const rowHash = await auditRowHash(prevHash, row)
    await db.update(auditLog).set({ prevHash, rowHash }).where(eq(auditLog.seq, row.seq))
    prevHash = rowHash
  }
}

describe("parseAuditVerifyArgs", () => {
  it("parses spaced and inline seq bounds", () => {
    expect(parseAuditVerifyArgs([])).toEqual({})
    expect(parseAuditVerifyArgs(["--from", "2", "--to", "4"])).toEqual({ from: 2, to: 4 })
    expect(parseAuditVerifyArgs(["--from=2"])).toEqual({ from: 2 })
  })

  it("rejects unknown flags, missing values and inverted bounds", () => {
    expect(() => parseAuditVerifyArgs(["--db", "x"])).toThrow(/unknown argument/)
    expect(() => parseAuditVerifyArgs(["--from"])).toThrow(/positive integer/)
    expect(() => parseAuditVerifyArgs(["--from", "0"])).toThrow(/positive integer/)
    expect(() => parseAuditVerifyArgs(["--from", "5", "--to", "2"])).toThrow(/greater/)
  })
})

describe("runAuditVerify", () => {
  it("prints the verified count and exits 0 for an intact chain", async () => {
    await sealedChain()
    const lines: string[] = []
    await expect(runAuditVerify(db, {}, (line) => lines.push(line))).resolves.toBe(0)
    expect(lines.join("\n")).toMatch(/audit chain ok: 3 row\(s\) verified/)
    expect(lines.join("\n")).toMatch(/anchors not verified/)
  })

  it("prints the break and exits 1 for a tampered row", async () => {
    await sealedChain()
    await db.update(auditLog).set({ action: "settings:tampered" }).where(eq(auditLog.seq, 2))
    const lines: string[] = []
    await expect(runAuditVerify(db, {}, (line) => lines.push(line))).resolves.toBe(1)
    expect(lines.join("\n")).toMatch(/broken at seq 2/)
  })
})
