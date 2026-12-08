import { openTestDb } from "@openmers/test-utils"
import { describe, expect, it } from "vitest"
import { createNodePlatform } from "../platform/node"
import { openNodeSqlite } from "../platform/node/sqlite"
import { SEED } from "./seed/constants"
import { seedDevRun } from "./seed/run"

const NOW = 1_700_000_000_000
const PASSWORD = "seed-test-password-1"

const TABLES = [
  "channels",
  "admin_users",
  "admin_accounts",
  "products",
  "product_variants",
  "stock_levels",
  "price_lists",
  "prices",
  "payment_methods",
  "customers",
  "orders",
  "order_lines",
  "payments",
  "fulfillments",
  "fulfillment_lines",
]

describe("seed:dev", () => {
  it("creates the dev dataset and adds nothing on a second run", async () => {
    const file = openTestDb({ file: true })
    const sqlite = openNodeSqlite(file.path)
    const platform = createNodePlatform({
      sqlite,
      now: () => NOW,
      kek: "seed-test-kek-0123456789abcdef",
    })
    const counts = () =>
      Object.fromEntries(
        TABLES.map((table) => [
          table,
          Number(sqlite.write.prepare(`SELECT count(*) FROM ${table}`).pluck().get()),
        ]),
      )
    const seed = () =>
      seedDevRun({
        platform,
        now: NOW,
        admin: { email: SEED.adminEmail, name: SEED.adminName, password: PASSWORD },
      })

    try {
      await seed()
      const first = counts()
      await seed()

      expect(counts()).toEqual(first)
      expect(first.orders).toBe(1)
      expect(first.payments).toBe(1)
      expect(first.fulfillments).toBe(1)
      expect(first.fulfillment_lines).toBe(1)
      expect(first.admin_users).toBe(1)
      expect(first.payment_methods).toBe(2)
      expect(first.product_variants).toBe(1)
      const paid = sqlite.write.prepare("SELECT payment_status FROM orders").pluck().get()
      const delivered = sqlite.write.prepare("SELECT state FROM fulfillments").pluck().get()
      expect(paid).toBe("paid")
      expect(delivered).toBe("delivered")
    } finally {
      sqlite.close()
      file.close()
    }
  })
})
