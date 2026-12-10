import { setSecret } from "@openmers/core"
import { hc } from "hono/client"
import { afterEach, describe, expect, it } from "vitest"
import { IYZICO_API_KEY, IYZICO_SECRET_KEY } from "../../commerce/iyzico"
import type { RpcApp } from "../../rpc"
import {
  admin,
  commerceHarness,
  type Harness,
  HOST,
  paidEvent,
  WEBHOOK_SECRET,
} from "../../shop/checkout/testHarness"

const closers: (() => void)[] = []
afterEach(() => {
  for (const close of closers.splice(0)) close()
})

const orders = (h: Harness) => h.one<number>("SELECT count(*) FROM orders")

/**
 * Fake iyzico: initialize returns a hosted page, every other call returns `state.detail`. The
 * route must never trust the callback body, so the detail response drives the test.
 */
function installFetch() {
  const real = globalThis.fetch
  const state = { detail: {} as unknown }
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input)
    const body = url.includes("/checkoutform/initialize")
      ? { status: "success", paymentPageUrl: "https://pay.test/session" }
      : state.detail
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { "content-type": "application/json" },
    })
  }) as typeof fetch
  return {
    state,
    restore: () => {
      globalThis.fetch = real
    },
  }
}

/** Creates the iyzico method with vault secrets; returns its row id. */
async function iyzicoMethod(h: Harness): Promise<number> {
  for (const ref of [IYZICO_API_KEY, IYZICO_SECRET_KEY]) {
    await setSecret(h.platform, ref, "sandbox-value", h.clock.now, { type: "system" })
  }
  const owner = await admin(h)
  const cookie = [...owner.jar].map(([key, value]) => `${key}=${value}`).join("; ")
  const methods = hc<RpcApp>(`http://${HOST}/rpc`, {
    fetch: (input: RequestInfo | URL, init?: RequestInit) => h.app.request(input, init),
    headers: { cookie },
  }).admin.paymentMethods
  const created = await methods.create.$post({
    json: {
      code: "iyzico",
      name: "iyzico",
      handlerCode: "iyzico",
      handlerArgs: { mode: "sandbox" },
    },
  })
  expect(created.status).toBe(200)
  return h.one<number>("SELECT id FROM payment_methods WHERE code = 'iyzico'")
}

async function reserve(h: Harness, method: string, key: string): Promise<string> {
  const c = h.client()
  await c.call("shop/cart/addLine", { variant: h.variant, quantity: 1 })
  const r = await c.call(
    "shop/checkout/reserve",
    { paymentMethod: method, email: "guest@example.com" },
    { "idempotency-key": key },
  )
  expect(r.status, JSON.stringify(r.json)).toBe(200)
  return r.json.reservation as string
}

/** What the shopper's browser posts back: a form-encoded token, no signature. */
const browserReturn = (h: Harness, code: string, body: string) =>
  h.app.request(`http://${HOST}/hooks/payments/${code}`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body,
  })

const paid = (reservation: string) => ({
  status: "success",
  paymentId: "pay_1",
  paymentStatus: "SUCCESS",
  paidPrice: "10.00",
  currency: "USD",
  conversationId: reservation,
})

describe("hosted payment browser return", () => {
  it("settles through fetchStatus and redirects with the reservation", async () => {
    const h = await commerceHarness(closers)
    const methodId = await iyzicoMethod(h)
    const fake = installFetch()
    closers.push(fake.restore)

    const rsv = await reserve(h, "iyzico", "br-settle-1")
    fake.state.detail = paid(rsv)
    const res = await browserReturn(h, "iyzico", "token=tok_1")

    expect(res.status).toBe(303)
    expect(res.headers.get("location")).toBe(`/checkout/return?reservation=${rsv}`)
    expect(orders(h)).toBe(1)
    expect(h.one<number>("SELECT payment_method_id FROM payments")).toBe(methodId)
  })

  it("answers a flat 303 without an order when the provider rejects the token", async () => {
    const h = await commerceHarness(closers)
    await iyzicoMethod(h)
    const fake = installFetch()
    closers.push(fake.restore)

    await reserve(h, "iyzico", "br-forged")
    fake.state.detail = { status: "failure", errorCode: "1000", errorMessage: "invalid token" }
    const res = await browserReturn(h, "iyzico", "token=forged")

    expect(res.status).toBe(303)
    expect(res.headers.get("location")).toBe("/checkout/return")
    expect(orders(h)).toBe(0)
  })

  it("repeated callbacks still yield one order and one payment", async () => {
    const h = await commerceHarness(closers)
    await iyzicoMethod(h)
    const fake = installFetch()
    closers.push(fake.restore)

    const rsv = await reserve(h, "iyzico", "br-repeat")
    fake.state.detail = paid(rsv)
    const first = await browserReturn(h, "iyzico", "token=tok_2")
    const second = await browserReturn(h, "iyzico", "token=tok_2")

    expect(first.status).toBe(303)
    expect(second.status).toBe(303)
    expect(second.headers.get("location")).toBe(`/checkout/return?reservation=${rsv}`)
    expect(orders(h)).toBe(1)
    expect(h.one<number>("SELECT count(*) FROM payments")).toBe(1)
  })

  it("does not settle a reservation that belongs to another payment method", async () => {
    const h = await commerceHarness(closers)
    await iyzicoMethod(h)
    const fake = installFetch()
    closers.push(fake.restore)

    const foreign = await reserve(h, "card", "br-foreign")
    fake.state.detail = paid(foreign)
    const res = await browserReturn(h, "iyzico", "token=tok_3")

    expect(res.status).toBe(303)
    expect(res.headers.get("location")).toBe("/checkout/return")
    expect(orders(h)).toBe(0)
  })
})

describe("signed payment webhook", () => {
  it("refuses a capture for another method's reservation and audits it once", async () => {
    const h = await commerceHarness(closers)
    const rsv = await reserve(h, "bank", "wh-foreign")
    const send = async () =>
      h.webhook("card", await h.fake.request(paidEvent(rsv, 1000), WEBHOOK_SECRET))

    expect((await send()).status).toBe(409)
    expect((await send()).status).toBe(409)
    expect(orders(h)).toBe(0)
    expect(h.one<string>("SELECT status FROM checkout_reservations")).not.toBe("settled")
    const audited = "SELECT count(*) FROM audit_log WHERE action = 'payment:method_mismatch'"
    expect(h.one<number>(audited)).toBe(1)
  })
})
