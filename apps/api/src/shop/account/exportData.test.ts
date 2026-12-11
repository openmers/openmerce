import { afterEach, describe, expect, it } from "vitest"
import { seedPii } from "../../admin/customers/anonymize.testUtils"
import { admin, commerceHarness, signedIn } from "../checkout/testHarness"
import { deliveredOrder } from "../returns/testOrder"

const closers: (() => void)[] = []
afterEach(() => {
  for (const close of closers.splice(0)) close()
})

const SECRETS = ["tok_secret", "call me", "prt_hash", "handoff_hash", "vip", '"z":3', "password"]

describe("shop account data export", () => {
  it("returns only the session customer's data and no secrets", async () => {
    const h = await commerceHarness(closers)
    const a = await signedIn(h, "a@example.com")
    const b = await signedIn(h, "b@example.com")
    const aId = h.one<number>("SELECT id FROM customers WHERE email_normalized = 'a@example.com'")
    const bId = h.one<number>("SELECT id FROM customers WHERE email_normalized = 'b@example.com'")
    await admin(h) // seedPii writes an admin-authored note
    seedPii(h, aId)
    const { orderId } = deliveredOrder(h, aId, 2)
    deliveredOrder(h, bId, 1)

    const own = await a.call("shop/account/exportData", {})
    expect(own.status).toBe(200)
    expect(own.res.headers.get("cache-control")).toBe("no-store")
    expect(own.json).toMatchObject({
      truncated: [],
      profile: { email: "a@example.com", firstName: "Alice" },
      addresses: [{ publicId: "adr_anon", city: "Berlin" }],
      paymentMethods: [{ id: "cpm_anon", handler: "manual" }],
      orders: [{ id: orderId, lines: [{ name: "Item", quantity: 2 }] }],
      consents: [{ purpose: "marketing", status: "granted" }],
    })
    const body = JSON.stringify(own.json)
    for (const secret of SECRETS) expect(body).not.toContain(secret)
    expect(body).not.toContain("b@example.com")

    const other = await b.call("shop/account/exportData", {})
    expect(other.json.profile.email).toBe("b@example.com")
    expect(JSON.stringify(other.json)).not.toContain(orderId)
  })

  it("refuses a visitor without a session", async () => {
    const h = await commerceHarness(closers)
    expect((await h.client().call("shop/account/exportData", {})).status).toBe(401)
  })
})
