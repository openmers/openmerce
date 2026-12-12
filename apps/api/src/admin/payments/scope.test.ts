import { createAdminUser } from "@openmers/test-utils"
import { afterEach, describe, expect, it } from "vitest"
import { admin, commerceHarness, NOW } from "../../shop/checkout/testHarness"

const closers: (() => void)[] = []
afterEach(() => {
  for (const close of closers.splice(0)) close()
})

describe("payment routes under an orders policy", () => {
  it("a policy-bound admin sees no pending transfers and cannot confirm one", async () => {
    const h = await commerceHarness(closers)
    const guest = h.client()
    await guest.call("shop/cart/addLine", { variant: h.variant, quantity: 1 })
    const r = await guest.call(
      "shop/checkout/reserve",
      { paymentMethod: "bank", email: "scoped@example.com" },
      { "idempotency-key": "scoped-key-0001" },
    )
    const reservation = r.json.reservation as string
    await admin(h)
    const created = await createAdminUser(h.sqlite.write, {
      email: "scoped-orders@example.com",
      password: "scoped-orders-123",
      role: { code: "scoped_orders", permissions: ["orders:read", "orders:write"] },
      now: NOW,
    })
    h.run(
      `INSERT INTO access_policies
         (public_id, name, role_id, admin_id, resource, condition, active, created_at, updated_at)
       VALUES ('pol_scoped_000001', 'test', NULL, ?, 'orders', ?, 1, ?, ?)`,
      created.id,
      JSON.stringify({ shipping_region: "XX" }),
      NOW,
      NOW,
    )
    const scoped = h.client()
    await scoped.call("admin/auth/login", {
      email: "scoped-orders@example.com",
      password: "scoped-orders-123",
    })

    expect((await scoped.call("admin/payments/pendingTransfers")).json.items).toEqual([])
    expect((await scoped.call("admin/payments/methodMismatches")).json.items).toEqual([])
    expect((await scoped.call("admin/payments/confirmTransfer", { reservation })).status).toBe(404)
    expect(h.one<number>("SELECT count(*) FROM orders")).toBe(0)
  })
})
