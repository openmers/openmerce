import { carts } from "@openmers/db"
import { describe, expect, it } from "vitest"
import { sqlitePlatform } from "../../core/src/features/__testing__/sqlitePlatform"
import { countRoundTrips } from "./roundTrips"
import { openTestDb } from "./sqlite"

const statement = (sql: string) => ({ sql, params: [] })

async function withPlatform(fn: (platform: ReturnType<typeof sqlitePlatform>) => Promise<void>) {
  const db = openTestDb()
  try {
    await fn(sqlitePlatform(db))
  } finally {
    db.close()
  }
}

describe("countRoundTrips", () => {
  it("counts a select once", async () => {
    await withPlatform(async (p) => {
      const wrapped = countRoundTrips(p)
      await wrapped.db.select().from(carts).limit(1)
      expect(wrapped.count()).toBe(1)
    })
  })

  it("counts a batch of three statements as one round trip", async () => {
    await withPlatform(async (p) => {
      const wrapped = countRoundTrips(p)
      await wrapped.batch([statement("SELECT 1"), statement("SELECT 2"), statement("SELECT 3")])
      expect(wrapped.count()).toBe(1)
    })
  })

  it("counts an atomic call as one round trip", async () => {
    await withPlatform(async (p) => {
      const wrapped = countRoundTrips(p)
      await wrapped.atomic([statement("SELECT 1"), statement("SELECT 2")])
      expect(wrapped.count()).toBe(1)
    })
  })

  it("resets the counter", async () => {
    await withPlatform(async (p) => {
      const wrapped = countRoundTrips(p)
      await wrapped.db.select().from(carts).limit(1)
      wrapped.reset()
      expect(wrapped.count()).toBe(0)
      await wrapped.readDb.select().from(carts).limit(1)
      expect(wrapped.count()).toBe(1)
    })
  })
})
