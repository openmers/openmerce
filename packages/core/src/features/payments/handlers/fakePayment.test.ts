import { describe, expect, it } from "vitest"
import { PaymentError } from "../types"
import { fakePayment } from "./fakePayment"

const ctx = { now: 1_700_000_000_000 }
const target = { publicId: "res_1", amount: 2500, currency: "TRY" }

function request(body: unknown) {
  return {
    body: JSON.stringify(body),
    headers: { get: (_name: string): string | null => null },
  }
}

describe("fake payment handler", () => {
  it("is a hosted handler named fake", () => {
    expect(fakePayment.code).toBe("fake")
    expect(fakePayment.kind).toBe("hosted")
  })

  it("redirects to the local page on the public base URL", async () => {
    const start = await fakePayment.createCheckout(ctx, target, { baseUrl: "https://shop.test" })
    expect(start).toEqual({
      redirectUrl: "https://shop.test/dev/fake-pay?reservation=res_1&amount=2500&currency=TRY",
    })
  })

  it("rejects a missing or invalid base URL", async () => {
    await expect(fakePayment.createCheckout(ctx, target, {})).rejects.toBeInstanceOf(PaymentError)
    await expect(
      fakePayment.createCheckout(ctx, target, { baseUrl: "not-a-url" }),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" })
  })

  it("normalizes an unsigned paid body and defaults to captured", async () => {
    const n = await fakePayment.verifyWebhook(
      ctx,
      request({
        kind: "paid",
        reservationPublicId: "res_1",
        reference: "pay_1",
        amount: 2500,
        currency: "TRY",
      }),
      {},
    )
    expect(n).toEqual({
      kind: "paid",
      eventId: "paid:pay_1:res_1",
      reservationPublicId: "res_1",
      reference: "pay_1",
      amount: 2500,
      currency: "TRY",
      captured: true,
    })
  })

  it("keeps an explicit event id and an authorization-only flag", async () => {
    const n = await fakePayment.verifyWebhook(
      ctx,
      request({
        eventId: "evt_1",
        kind: "paid",
        reservationPublicId: "res_1",
        reference: "pay_1",
        amount: 100,
        currency: "TRY",
        captured: false,
      }),
      {},
    )
    expect(n).toMatchObject({ kind: "paid", eventId: "evt_1", captured: false })
  })

  it("normalizes a release body without an amount", async () => {
    const n = await fakePayment.verifyWebhook(
      ctx,
      request({ kind: "release", reservationPublicId: "res_1", reference: "pay_1" }),
      {},
    )
    expect(n).toEqual({
      kind: "release",
      eventId: "release:pay_1:res_1",
      reservationPublicId: "res_1",
      reference: "pay_1",
    })
  })

  it("rejects malformed and incomplete bodies", async () => {
    expect(
      await fakePayment.verifyWebhook(ctx, { body: "{not json", headers: { get: () => null } }, {}),
    ).toBeNull()
    expect(await fakePayment.verifyWebhook(ctx, request({ kind: "unknown" }), {})).toBeNull()
    expect(
      await fakePayment.verifyWebhook(
        ctx,
        request({ kind: "paid", reservationPublicId: "res_1", reference: "pay_1" }),
        {},
      ),
    ).toBeNull()
  })
})
