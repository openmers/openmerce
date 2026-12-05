// Contract use of the pure leak gate (roadmap 6.8, line 292): a few representative admin responses
// already exercised by the API tests must pass the same scanner shipped to production callers.
import { leakGate } from "@openmers/core"
import { afterEach, describe, expect, it } from "vitest"
import { closeHarnesses, harness, setupAndLogin } from "./admin/tax/__testing__/harness"
import { admin, commerceHarness, guestPurchase } from "./shop/checkout/testHarness"

const closers: (() => void)[] = []
afterEach(() => {
  for (const close of closers.splice(0)) close()
  closeHarnesses()
})

const jsonOf = async (res: Response) => ((await res.json()) as { json: unknown }).json

describe("API responses pass leakGate", () => {
  it("admin tax category and preset responses carry no internal ids or tokens", async () => {
    const h = await harness()
    const cookie = await setupAndLogin(h)
    for (const path of ["tax/categories/list", "tax/presets/list"]) {
      const res = await h.call(path, {}, cookie)
      expect(res.status, path).toBe(200)
      expect(leakGate(await jsonOf(res)), path).toEqual([])
    }
  })

  it("admin product and order responses carry no internal ids or tokens", async () => {
    const h = await commerceHarness(closers)
    const { order } = await guestPurchase(h)
    const a = await admin(h)

    const products = await a.call("admin/products/list", {})
    expect(products.status).toBe(200)
    expect(leakGate(products.json)).toEqual([])
    const publicId = products.json.items[0]?.publicId as string
    const product = await a.call("admin/products/get", { publicId })
    expect(product.status).toBe(200)
    expect(leakGate(product.json)).toEqual([])

    const orders = await a.call("admin/orders/list", {})
    expect(orders.status).toBe(200)
    expect(leakGate(orders.json)).toEqual([])
    const got = await a.call("admin/orders/get", { id: order.id })
    expect(got.status).toBe(200)
    expect(leakGate(got.json)).toEqual([])
  })
})
