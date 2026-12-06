import { afterEach, describe, expect, it } from "vitest"
import { commerceHarness, type Json, signedIn } from "./testHarness"

const closers: (() => void)[] = []
afterEach(() => {
  for (const close of closers.splice(0)) close()
})

describe("shop.checkout.handoff", () => {
  it("issues a code for the customer's cart and redeems it into an om_s session", async () => {
    const h = await commerceHarness(closers)
    const mobile = await signedIn(h, "mobile@example.com")
    expect(
      (await mobile.call("shop/cart/addLine", { variant: h.variant, quantity: 1 })).status,
    ).toBe(200)

    expect((await h.client().call("shop/checkout/handoff/issue")).status).toBe(400)

    const issued = await mobile.call("shop/checkout/handoff/issue")
    expect(issued.status).toBe(200)
    expect(issued.json.expiresAt).toBe(1_700_000_000_000 + 60_000)
    const code = issued.json.code as string
    expect(code).toMatch(/^otk_/)

    const web = h.client()
    const redeemed = await web.call("shop/checkout/handoff/redeem", { code })
    expect(redeemed.status).toBe(200)
    expect(web.jar.has("om_s")).toBe(true)
    const me = await web.call("shop/account/me")
    expect(me.status).toBe(200)
    expect((me.json.customer as Json).email).toBe("mobile@example.com")
  })

  it("rejects a reused code with the same response as an unknown one", async () => {
    const h = await commerceHarness(closers)
    const mobile = await signedIn(h, "second@example.com")
    await mobile.call("shop/cart/addLine", { variant: h.variant, quantity: 1 })
    const { code } = (await mobile.call("shop/checkout/handoff/issue")).json
    expect((await h.client().call("shop/checkout/handoff/redeem", { code })).status).toBe(200)

    const reused = await h.client().call("shop/checkout/handoff/redeem", { code })
    const unknown = await h.client().call("shop/checkout/handoff/redeem", {
      code: "otk_bilinmeyen",
    })
    expect(reused.status).toBe(400)
    expect(unknown.status).toBe(400)
    expect(JSON.stringify(reused.json)).toBe(JSON.stringify(unknown.json))
  })
})
