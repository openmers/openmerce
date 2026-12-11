import { createAdminUser } from "@openmers/test-utils"
import { describe, expect, it } from "vitest"
import { rpcTestClient } from "../../rpc/__testing__/hc"
import {
  cookieOf,
  HOST,
  harness,
  NOW,
  OWNER,
  pair,
  setupAndLogin,
} from "../products/__testing__/harness"

const DEFAULTS = { lowStockThreshold: 5 }

describe("admin stock settings", () => {
  it("returns the defaults when unset", async () => {
    const h = await harness()
    const cookie = await setupAndLogin(h)
    const stock = rpcTestClient(h.app, HOST, cookie).admin.stock
    const res = await stock.settings.get.$post({ json: {} })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual(DEFAULTS)
  })

  it("requires settings:read to read and settings:write to update", async () => {
    const h = await harness()
    expect((await h.call("setup/create", OWNER)).status).toBe(200)
    const anonymous = rpcTestClient(h.app, HOST).admin.stock
    expect((await anonymous.settings.get.$post({ json: {} })).status).toBe(401)

    await createAdminUser(h.sqlite.write, {
      publicId: "adm_stock_reader",
      name: "Reader",
      email: "stock-reader@example.com",
      password: "stock-reader-123",
      role: { code: "stock_reader", permissions: ["settings:read"], channelId: 1 },
      now: NOW,
    })
    const login = await h.call("auth/login", {
      email: "stock-reader@example.com",
      password: "stock-reader-123",
    })
    const stock = rpcTestClient(h.app, HOST, pair(cookieOf(login))).admin.stock
    expect((await stock.settings.get.$post({ json: {} })).status).toBe(200)
    expect((await stock.settings.update.$post({ json: { lowStockThreshold: 2 } })).status).toBe(403)
  })

  it("updates the threshold and rejects values outside 0..10000", async () => {
    const h = await harness()
    const cookie = await setupAndLogin(h)
    const client = rpcTestClient(h.app, HOST, cookie).admin
    const stock = client.stock
    h.setup()
    await client.products.importCsv.$post({
      json: { csv: "sku,name,taxCategoryCode\nLOW-1,Low,standard" },
    })
    h.sqlite.write.prepare("DELETE FROM outbox").run()

    const updated = await stock.settings.update.$post({ json: { lowStockThreshold: 12 } })
    expect(updated.status).toBe(200)
    expect(await updated.json()).toEqual({ lowStockThreshold: 12 })

    // Storefront buckets are precomputed, so each product is queued for a rebuild.
    expect(
      h.sqlite.write.prepare("SELECT count(*) AS n FROM outbox WHERE kind = 'reindex'").get(),
    ).toEqual({ n: 1 })

    const got = await stock.settings.get.$post({ json: {} })
    expect(await got.json()).toEqual({ lowStockThreshold: 12 })

    expect((await stock.settings.update.$post({ json: { lowStockThreshold: -1 } })).status).toBe(
      400,
    )
    expect(
      (await stock.settings.update.$post({ json: { lowStockThreshold: 10_001 } })).status,
    ).toBe(400)
    expect((await stock.settings.update.$post({ json: { lowStockThreshold: 2.5 } })).status).toBe(
      400,
    )
  })
})
