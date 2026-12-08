import { describe, expect, it } from "vitest"
import { verifyIyzicoWebhook } from "./webhook"

const encoder = new TextEncoder()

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
}
const SIGNATURE_HEADER = "x-iyz-signature-v3"

function headers(value: string | null) {
  return { get: (name: string) => (name.toLowerCase() === SIGNATURE_HEADER ? value : null) }
}

describe("iyzico webhook", () => {
  it("verifies the HPP formula and normalizes a successful payment", async () => {
    const payload = {
      paymentConversationId: "res_1",
      iyziPaymentId: "22483975",
      token: "tok_1",
      status: "SUCCESS",
      iyziEventType: "CHECKOUT_FORM_AUTH",
      iyziReferenceCode: "evt_1",
      paidPrice: "10.50",
      currency: "TRY",
    }
    const signed = `${ARGS.secretKey}${payload.iyziEventType}${payload.iyziPaymentId}${payload.token}${payload.paymentConversationId}${payload.status}`
    const signature = await expectedHmacHex(ARGS.secretKey, signed)

    const normalized = await verifyIyzicoWebhook(ARGS, {
      body: JSON.stringify(payload),
      headers: headers(signature),
    })
    expect(normalized).toMatchObject({
      kind: "paid",
      reservationPublicId: "res_1",
      reference: "22483975",
      amount: 1050,
      currency: "TRY",
      eventId: "evt_1",
      captured: true,
    })
  })

  it("verifies the direct formula and maps FAILURE to release", async () => {
    const payload = {
      paymentConversationId: "res_1",
      paymentId: "22484059",
      status: "FAILURE",
      iyziEventType: "API_AUTH",
      iyziReferenceCode: "evt_2",
    }
    const signed = `${ARGS.secretKey}${payload.iyziEventType}${payload.paymentId}${payload.paymentConversationId}${payload.status}`
    const signature = await expectedHmacHex(ARGS.secretKey, signed)

    const normalized = await verifyIyzicoWebhook(ARGS, {
      body: JSON.stringify(payload),
      headers: headers(signature),
    })
    expect(normalized).toMatchObject({
      kind: "release",
      reservationPublicId: "res_1",
      reference: "22484059",
      eventId: "evt_2",
    })
  })

  it("rejects a wrong signature, a missing header and malformed payloads", async () => {
    const payload = {
      paymentConversationId: "res_1",
      paymentId: "1",
      status: "SUCCESS",
      iyziEventType: "API_AUTH",
    }
    expect(
      await verifyIyzicoWebhook(ARGS, {
        body: JSON.stringify(payload),
        headers: headers("00".repeat(32)),
      }),
    ).toBeNull()
    expect(
      await verifyIyzicoWebhook(ARGS, { body: JSON.stringify(payload), headers: headers(null) }),
    ).toBeNull()
    expect(
      await verifyIyzicoWebhook(ARGS, { body: "{}", headers: headers("ff".repeat(32)) }),
    ).toBeNull()
  })
})
