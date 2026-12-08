import { PaymentError } from "@openmers/core"
import { describe, expect, it } from "vitest"
import { createIyzicoPaymentHandler } from "./handler"
import type { FetchLike } from "./http"

const encoder = new TextEncoder()

/** Independent HMAC-SHA256 helper used only to check request/webhook signatures. */
async function expectedHmacHex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  )
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(message))
  return [...new Uint8Array(signature)].map((b) => b.toString(16).padStart(2, "0")).join("")
}

const ARGS = {
  apiKey: "fake-api-key",
  secretKey: "fake-secret-key",
  callbackUrl: "https://shop.test/callback",
  mode: "sandbox" as const,
}

type Call = { url: string; init: RequestInit }

function at<T>(items: T[], index: number): T {
  const value = items[index]
  if (value === undefined) throw new Error(`missing item ${index}`)
  return value
}

function method<T>(value: T | undefined, name: string): T {
  if (value === undefined) throw new Error(`${name} missing`)
  return value
}

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), { status: 200 })
}

function recorder(responses: Array<unknown | (() => Response | never)>): {
  fetch: FetchLike
  calls: Call[]
} {
  const calls: Call[] = []
  const fetch: FetchLike = async (url, init = {}) => {
    calls.push({ url, init })
    const next = responses.shift()
    if (next === undefined) throw new Error(`unexpected fetch call: ${url}`)
    if (typeof next === "function") return (next as () => Response)()
    return json(next)
  }
  return { fetch, calls }
}

function authShape(call: Call): { randomKey: string; signature: string; apiKey: string } {
  const headers = call.init.headers as Record<string, string>
  const authorization = headers.authorization ?? ""
  expect(authorization.startsWith("IYZWSv2 ")).toBe(true)
  const plain = atob(authorization.slice("IYZWSv2 ".length))
  const match = /^apiKey:(.+?)&randomKey:([0-9a-f]+)&signature:([0-9a-f]{64})$/.exec(plain)
  if (!match) throw new Error(`bad authorization: ${plain}`)
  expect(headers["x-iyzi-rnd"]).toBe(match[2])
  return { apiKey: match[1] ?? "", randomKey: match[2] ?? "", signature: match[3] ?? "" }
}

describe("iyzico handler", () => {
  it("starts a checkout form and signs the initialize request", async () => {
    const { fetch, calls } = recorder([
      { status: "success", paymentPageUrl: "https://pay.test/cf/1" },
    ])
    const handler = createIyzicoPaymentHandler({ fetch })

    const result = await handler.createCheckout(
      { now: 0 },
      { publicId: "res_1", amount: 1050, currency: "TRY" },
      ARGS,
    )

    expect(result).toEqual({ redirectUrl: "https://pay.test/cf/1" })
    expect(calls[0]?.url).toBe(
      "https://sandbox-api.iyzipay.com/payment/iyzipos/checkoutform/initialize/auth/ecom",
    )
    const signed = authShape(at(calls, 0))
    const body = JSON.parse(String(calls[0]?.init.body))
    expect(body.price).toBe("10.50")
    expect(body.paidPrice).toBe("10.50")
    expect(body.conversationId).toBe("res_1")
    expect(body.basketId).toBe("res_1")
    expect(body.currency).toBe("TRY")
    expect(body.callbackUrl).toBe("https://shop.test/callback")
    // Signed over the exact path and body that were sent.
    const expected = await expectedHmacHex(
      ARGS.secretKey,
      signed.randomKey +
        "/payment/iyzipos/checkoutform/initialize/auth/ecom" +
        String(calls[0]?.init.body),
    )
    expect(signed.signature).toBe(expected)
  })

  it("maps an iyzico failure response to the port error", async () => {
    const { fetch } = recorder([
      { status: "failure", errorCode: "1000", errorMessage: "invalid signature" },
    ])
    const handler = createIyzicoPaymentHandler({ fetch })

    await expect(
      handler.createCheckout({ now: 0 }, { publicId: "res_1", amount: 1, currency: "TRY" }, ARGS),
    ).rejects.toBeInstanceOf(PaymentError)
  })

  it("refunds by payment transaction id with a decimal amount string", async () => {
    const { fetch, calls } = recorder([
      {
        status: "success",
        paymentId: "123",
        currency: "TRY",
        itemTransactions: [{ paymentTransactionId: "txn_1", paidPrice: "10.50" }],
      },
      { status: "success", refundHostReference: "rh_1" },
    ])
    const handler = createIyzicoPaymentHandler({ fetch })

    const result = await method(handler.refund, "refund")(
      { now: 0 },
      { publicId: "pay_1", reference: "123", amount: 1050, currency: "TRY" },
      350,
      ARGS,
      { idempotencyKey: "key-1" },
    )

    expect(result).toEqual({ ok: true, providerRefundId: "rh_1" })
    expect(calls[0]?.url).toBe("https://sandbox-api.iyzipay.com/payment/detail")
    expect(calls[1]?.url).toBe("https://sandbox-api.iyzipay.com/payment/refund")
    const body = JSON.parse(String(calls[1]?.init.body))
    expect(body).toMatchObject({
      paymentTransactionId: "txn_1",
      price: "3.50",
      currency: "TRY",
      conversationId: "pay_1",
    })
    authShape(at(calls, 1))
  })

  it("returns ok:false when the provider declines the refund", async () => {
    const { fetch } = recorder([
      {
        status: "success",
        paymentId: "123",
        itemTransactions: [{ paymentTransactionId: "txn_1" }],
      },
      { status: "failure", errorCode: "10051", errorMessage: "not sufficient funds" },
    ])
    const handler = createIyzicoPaymentHandler({ fetch })

    const result = await method(handler.refund, "refund")(
      { now: 0 },
      { publicId: "pay_1", reference: "123", amount: 1050, currency: "TRY" },
      1050,
      ARGS,
      { idempotencyKey: "key-2" },
    )
    expect(result).toEqual({ ok: false, reason: "not sufficient funds" })
  })

  it("rethrows network failures so a refund stays unknown (never retried blindly)", async () => {
    const fetch: FetchLike = async () => {
      throw new TypeError("fetch failed")
    }
    const handler = createIyzicoPaymentHandler({ fetch })

    await expect(
      method(handler.refund, "refund")(
        { now: 0 },
        { publicId: "pay_1", reference: "123", amount: 1050, currency: "TRY" },
        1050,
        ARGS,
        { idempotencyKey: "key-3" },
      ),
    ).rejects.toThrow("fetch failed")
  })

  it("uses basketId when payment detail omits conversationId", async () => {
    const { fetch } = recorder([
      {
        status: "success",
        paymentId: "123",
        paymentStatus: "SUCCESS",
        paidPrice: "10.50",
        currency: "TRY",
        basketId: "res_1",
      },
    ])
    const handler = createIyzicoPaymentHandler({ fetch })

    const normalized = await method(handler.fetchStatus, "fetchStatus")({ now: 0 }, "123", ARGS)
    expect(normalized).toMatchObject({ kind: "paid", reservationPublicId: "res_1" })
  })

  it("re-reads the truth from payment detail", async () => {
    const { fetch } = recorder([
      {
        status: "success",
        paymentId: "123",
        paymentStatus: "SUCCESS",
        paidPrice: "10.50",
        currency: "TRY",
        conversationId: "res_1",
      },
    ])
    const handler = createIyzicoPaymentHandler({ fetch })

    const normalized = await method(handler.fetchStatus, "fetchStatus")({ now: 0 }, "123", ARGS)
    expect(normalized).toMatchObject({
      kind: "paid",
      reservationPublicId: "res_1",
      reference: "123",
      amount: 1050,
      currency: "TRY",
      captured: true,
    })
  })

  it("recognizes the checkout form's browser return by its form token only", () => {
    const handler = createIyzicoPaymentHandler()
    const browserReturn = method(handler.browserReturn, "browserReturn")
    const request = (body: string, contentType: string) => ({
      body,
      headers: {
        get: (name: string) => (name.toLowerCase() === "content-type" ? contentType : null),
      },
    })

    expect(browserReturn(request("token=tok_1", "application/x-www-form-urlencoded"))).toBe("tok_1")
    expect(
      browserReturn(request("token=tok_2", "application/x-www-form-urlencoded; charset=UTF-8")),
    ).toBe("tok_2")
    expect(browserReturn(request("token=", "application/x-www-form-urlencoded"))).toBeNull()
    expect(browserReturn(request('{"token":"tok_3"}', "application/json"))).toBeNull()
  })
})
