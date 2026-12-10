import { createUnsubscribeSigner } from "@openmers/core"
import { afterEach, describe, expect, it } from "vitest"
import { commerceHarness, NOW, signedIn } from "../checkout/testHarness"

// same secret the commerce harness passes as `authSecret`
const signer = createUnsubscribeSigner("test-auth-secret-0123456789abcdef0123")

const closers: (() => void)[] = []
afterEach(() => {
  for (const close of closers.splice(0)) close()
})

describe("shop account consent", () => {
  it("reads and changes the session customer's own marketing consent", async () => {
    const h = await commerceHarness(closers)
    expect((await h.client().call("shop/account/consent/get")).status).toBe(401)
    const c = await signedIn(h, "m@example.com")

    expect((await c.call("shop/account/consent/get")).json).toEqual({ marketingEmail: false })
    const set = await c.call("shop/account/consent/set", { marketingEmail: true })
    expect(set.status).toBe(200)
    expect(set.res.headers.get("cache-control")).toBe("no-store")
    expect((await c.call("shop/account/consent/get")).json).toEqual({ marketingEmail: true })
    expect((await c.call("shop/account/consent/set", { marketingEmail: "yes" })).status).toBe(400)
    expect(h.one<string>("SELECT group_concat(source) FROM consents")).toBe("account")
  })

  it("unsubscribe answers ok for every token and withdraws only a valid one", async () => {
    const h = await commerceHarness(closers)
    const c = await signedIn(h, "u@example.com")
    await c.call("shop/account/consent/set", { marketingEmail: true })
    const anon = h.client()

    for (const token of ["garbage", await signer.sign("nobody@example.com")]) {
      const r = await anon.call("shop/account/consent/unsubscribe", { token })
      expect(r.status).toBe(200)
      expect(r.json).toEqual({ ok: true })
    }
    const token = await signer.sign("u@example.com")
    expect((await anon.call("shop/account/consent/unsubscribe", { token })).json).toEqual({
      ok: true,
    })
    await anon.call("shop/account/consent/unsubscribe", { token })

    expect((await c.call("shop/account/consent/get")).json).toEqual({ marketingEmail: false })
    expect(h.one<string>("SELECT group_concat(source, ',') FROM consents")).toBe(
      "account,unsubscribe",
    )
  })

  it("checkout records the marketing consent box, nothing without it", async () => {
    const h = await commerceHarness(closers)
    const buy = async (email: string, consents: string[], key: string) => {
      const c = h.client()
      await c.call("shop/cart/addLine", { variant: h.variant, quantity: 1 })
      const r = await c.call(
        "shop/checkout/reserve",
        { paymentMethod: "cod", email, consents },
        { "idempotency-key": key },
      )
      expect(r.status).toBe(200)
    }
    await buy("plain@example.com", ["personalized_notice"], "consent-key-0001")
    await buy("opt-in@example.com", ["marketing_email"], "consent-key-0002")

    const rows = h.sqlite.write
      .prepare(
        `SELECT c.email_normalized AS email, k.status, k.source, k.created_at AS at
         FROM consents k JOIN customers c ON c.id = k.customer_id`,
      )
      .all()
    expect(rows).toEqual([
      { email: "opt-in@example.com", status: "granted", source: "checkout", at: NOW },
    ])
  })
})
