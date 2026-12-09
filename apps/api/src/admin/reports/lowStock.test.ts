import { describe, expect, it } from "vitest"
import { harness, setupAndLogin } from "../products/__testing__/harness"
import { addStockLevel, addStockLocation } from "./__testing__/reportSeed"
import { addChannel, addVariant, body, mainChannel } from "./__testing__/seed"

type LowStockBody = {
  items: {
    variantPublicId: string
    productName: string
    variantName: string
    sku: string | null
    available: number
  }[]
}

function seedStock(h: Awaited<ReturnType<typeof harness>>) {
  const main = mainChannel(h)
  const beta = addChannel(h, "chn_beta", "beta")
  const mainLoc = addStockLocation(h, "loc_main", main)
  const betaLoc = addStockLocation(h, "loc_beta", beta)
  const a = addVariant(h, "var_a", "prd_a", "SKU-A")
  const b = addVariant(h, "var_b", "prd_b", "SKU-B")
  const c = addVariant(h, "var_c", "prd_c", "SKU-C")
  const d = addVariant(h, "var_d", "prd_d", "SKU-D")
  addStockLevel(h, a, mainLoc, 10, 10) // available 0
  addStockLevel(h, b, mainLoc, 8, 3) // available 5
  addStockLevel(h, c, mainLoc, 20) // available 20
  addStockLevel(h, d, betaLoc, 1) // only on the other channel
  return { main, beta }
}

describe("admin reports low stock", () => {
  it("ranks tracked variants by available stock and applies the threshold", async () => {
    const h = await harness()
    seedStock(h)
    const cookie = await setupAndLogin(h)

    const view = await body<LowStockBody>(await h.call("reports/lowStock", {}, cookie))
    expect(view.items.map((item) => item.sku)).toEqual(["SKU-A", "SKU-B"])
    expect(view.items.map((item) => item.available)).toEqual([0, 5])
    expect(view.items[0]).toMatchObject({
      variantPublicId: "var_a",
      productName: "Product prd_a",
      variantName: "Medium",
    })

    const wide = await body<LowStockBody>(
      await h.call("reports/lowStock", { threshold: 20 }, cookie),
    )
    expect(wide.items.map((item) => item.sku)).toEqual(["SKU-A", "SKU-B", "SKU-C"])

    const one = await body<LowStockBody>(await h.call("reports/lowStock", { limit: 1 }, cookie))
    expect(one.items.map((item) => item.sku)).toEqual(["SKU-A"])
  })

  it("counts only the request channel's warehouses", async () => {
    const h = await harness()
    seedStock(h)
    const cookie = await setupAndLogin(h)

    const res = await h.app.request("http://shop.test/rpc/admin/reports/lowStock", {
      method: "POST",
      headers: { "content-type": "application/json", cookie, "x-openmers-channel": "beta" },
      body: JSON.stringify({ json: {} }),
    })
    const view = await body<LowStockBody>(res)
    expect(view.items.map((item) => item.variantPublicId)).toEqual(["var_d"])
  })

  it("requires reports:read", async () => {
    const h = await harness()
    await setupAndLogin(h)
    expect((await h.call("reports/lowStock", {})).status).toBe(401)
  })
})
