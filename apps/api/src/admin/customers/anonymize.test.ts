import { describe, expect, it } from "vitest"
import { guestPurchase, signedIn } from "../../shop/checkout/testHarness"
import {
  closeOrders,
  count,
  customerId,
  seedPii,
  withAdmin,
  ZERO_TABLES,
} from "./anonymize.testUtils"

describe("admin customers anonymize", () => {
  it("erases PII in one batch, keeps orders/channel/consents, and blocks sign-in", async () => {
    const { h, owner: a } = await withAdmin()
    const { order } = await guestPurchase(h, 1, "alice@example.com")
    await signedIn(h, "alice@example.com")
    const id = customerId(h, "alice@example.com")
    const publicId = h.one<string>("SELECT public_id FROM customers WHERE id = ?", id)
    const userId = seedPii(h, id)
    closeOrders(h, id)

    const r = await a.call("admin/customers/anonymize", { id: publicId })
    expect(r.status).toBe(200)
    expect(r.json).toEqual({ ok: true, changed: true })

    const row = h.sqlite.write
      .prepare(
        "SELECT state, email, email_normalized, first_name, company_name, phone, user_id, custom_fields, metadata, private_metadata FROM customers WHERE id = ?",
      )
      .get(id) as Record<string, unknown>
    expect(row).toEqual({
      state: "anonymized",
      email: `anon+${id}@invalid`,
      email_normalized: `anon+${id}@invalid`,
      first_name: null,
      company_name: null,
      phone: null,
      user_id: null,
      custom_fields: null,
      metadata: null,
      private_metadata: null,
    })
    expect(count(h, "SELECT count(*) FROM customers WHERE id = ?", id)).toBe(1)
    for (const table of ZERO_TABLES) {
      expect(count(h, `SELECT count(*) FROM ${table}`), table).toBe(0)
    }
    expect(
      count(h, "SELECT count(*) FROM carts WHERE customer_id = ? AND status = 'active'", id),
    ).toBe(0)
    expect(count(h, "SELECT count(*) FROM orders WHERE public_id = ?", order.id)).toBe(1)
    expect(count(h, "SELECT count(*) FROM consents WHERE customer_id = ?", id)).toBe(1)
    expect(count(h, "SELECT count(*) FROM customer_channels WHERE customer_id = ?", id)).toBe(1)
    expect(
      count(
        h,
        "SELECT count(*) FROM audit_log WHERE action = 'customers:write' AND entity_public_id = ?",
        publicId,
      ),
    ).toBe(1)

    const got = await a.call("admin/customers/get", { id: publicId })
    expect(got.status).toBe(200)
    expect(got.json.customer).toMatchObject({
      id: publicId,
      email: `anon+${id}@invalid`,
      state: "anonymized",
      orderCount: 1,
      addressCount: 0,
    })
    const list = await a.call("admin/customers/list", {})
    expect(list.json.items.map((c: { id: string }) => c.id)).toContain(publicId)

    const stranger = h.client()
    const signIn = await stranger.call("shop/account/auth/signIn", {
      email: "alice@example.com",
      password: "correct-password-1",
    })
    expect(signIn.status).not.toBe(200)
    expect(stranger.jar.has("om_s")).toBe(false)
    expect(userId).toBeGreaterThan(0)
  })

  it("is an idempotent no-op once anonymized", async () => {
    const { h, owner: a } = await withAdmin()
    await guestPurchase(h, 1, "again@example.com")
    const id = customerId(h, "again@example.com")
    const publicId = h.one<string>(
      "SELECT public_id FROM customers WHERE email_normalized = 'again@example.com'",
    )
    closeOrders(h, id)
    expect((await a.call("admin/customers/anonymize", { id: publicId })).json.changed).toBe(true)
    const again = await a.call("admin/customers/anonymize", { id: publicId })
    expect(again.status).toBe(200)
    expect(again.json).toEqual({ ok: true, changed: false })
  })

  it("refuses a customer with an open order with a coded error", async () => {
    const { h, owner: a } = await withAdmin()
    await guestPurchase(h, 1, "open-order@example.com")
    const id = customerId(h, "open-order@example.com")
    const publicId = h.one<string>("SELECT public_id FROM customers WHERE id = ?", id)

    const r = await a.call("admin/customers/anonymize", { id: publicId })
    expect(r.status).toBe(409)
    expect(r.json).toMatchObject({
      code: "ANONYMIZE_BLOCKED",
      data: { blockers: ["open_orders"], openOrders: 1, openReturns: 0 },
    })
    expect((r.json as { message: string }).message).not.toContain("ord_")
    expect(h.one<string>("SELECT state FROM customers WHERE id = ?", id)).toBe("active")
  })
})
