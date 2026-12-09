import { setSecret } from "@openmers/core"
import { hc } from "hono/client"
import { afterEach, describe, expect, it } from "vitest"
import { IYZICO_API_KEY, IYZICO_SECRET_KEY } from "../../commerce/iyzico"
import type { RpcApp } from "../../rpc"
import { admin, commerceHarness, HOST } from "./testHarness"

/** Payment-method admin client carrying the signed-in owner's session cookie. */
function paymentMethods(h: Awaited<ReturnType<typeof commerceHarness>>, jar: Map<string, string>) {
  const cookie = [...jar].map(([key, value]) => `${key}=${value}`).join("; ")
  return hc<RpcApp>(`http://${HOST}/rpc`, {
    fetch: (input: RequestInfo | URL, init?: RequestInit) => h.app.request(input, init),
    headers: { cookie },
  }).admin.paymentMethods
}

const closers: (() => void)[] = []
afterEach(() => {
  for (const close of closers.splice(0)) close()
})

describe("iyzico payment method", () => {
  it("is created by an admin, listed at checkout and starts hosted checkout", async () => {
    const h = await commerceHarness(closers)
    for (const ref of [IYZICO_API_KEY, IYZICO_SECRET_KEY]) {
      await setSecret(h.platform, ref, "sandbox-value", h.clock.now, { type: "system" })
    }

    const owner = await admin(h)
    const created = await paymentMethods(h, owner.jar).create.$post({
      json: {
        code: "iyzico",
        name: "iyzico",
        handlerCode: "iyzico",
        handlerArgs: { mode: "sandbox" },
      },
    })
    expect(created.status).toBe(200)
    expect(await created.json()).toMatchObject({ ok: true, code: "iyzico" })

    const shopper = h.client()
    await shopper.call("shop/cart/addLine", { variant: h.variant, quantity: 1 })
    const cart = await shopper.call("shop/cart/get")
    expect(cart.status).toBe(200)
    expect(cart.json.cart.paymentMethods).toContainEqual({ code: "iyzico", name: "iyzico" })

    // Fake fetch: the handler must never touch the network in this test.
    const calls: string[] = []
    const realFetch = globalThis.fetch
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      calls.push(String(input))
      return new Response(
        JSON.stringify({ status: "success", paymentPageUrl: "https://pay.test/session" }),
        { status: 200, headers: { "content-type": "application/json" } },
      )
    }) as typeof fetch
    try {
      const reserved = await shopper.call(
        "shop/checkout/reserve",
        { paymentMethod: "iyzico", email: "guest@example.com" },
        { "idempotency-key": "iyzico-start-1" },
      )
      expect(reserved.status).toBe(200)
      expect(reserved.json.next).toMatchObject({
        kind: "redirect",
        url: "https://pay.test/session",
      })
      expect(calls).toHaveLength(1)
      expect(calls[0]).toContain("/payment/iyzipos/checkoutform/initialize/auth/ecom")
    } finally {
      globalThis.fetch = realFetch
    }
  })
})
