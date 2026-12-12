import { describeOnTargets } from "@openmers/test-utils"
import { expect, it, vi } from "vitest"
import type { PaymentHandler } from "../../payments/port/paymentHandler"
import { NOW, stockSeed as setup } from "../edit/__testing__/stockSeed"
import { cancelOrder } from "./cancelOrder"

const failNext = vi.hoisted(() => ({ count: 0 }))

vi.mock("../../payments/refunds/createRefund", async (importOriginal) => {
  const real = await importOriginal<typeof import("../../payments/refunds/createRefund")>()
  return {
    ...real,
    createRefund: async (...args: Parameters<typeof real.createRefund>) => {
      if (failNext.count > 0) {
        failNext.count--
        throw new Error("database is locked")
      }
      return real.createRefund(...args)
    },
  }
})

describeOnTargets("cancelOrder refunds", (getDb) => {
  it("keeps refunding the other payments when one refund throws", async () => {
    const s = await setup(getDb)
    for (const publicId of ["pay_a", "pay_b"]) {
      s.run(
        `INSERT INTO payments (public_id, order_id, payment_method_id, amount, currency, state,
           created_at, updated_at) VALUES (?, ?, ?, 1000, 'USD', 'settled', ?, ?)`,
        publicId,
        s.order,
        s.payment,
        NOW,
        NOW,
      )
    }
    const refund = vi.fn(async () => ({ ok: true as const }))
    const method = { handler: { refund } as unknown as PaymentHandler, args: {} }
    failNext.count = 1
    const result = await cancelOrder(
      { ...s.ctx, now: NOW + 5 },
      { orderPublicId: "ord_st", methodOf: () => method },
    )
    expect(result.cancelled).toBe(true)
    expect(result.failedRefunds).toEqual([
      { paymentPublicId: "pay_a", error: "database is locked" },
    ])
    expect(result.refunds.map((r) => r.state)).toEqual(["settled"])
    expect(refund).toHaveBeenCalledTimes(1)
    expect(s.one("SELECT refunded_amount FROM payments WHERE public_id = 'pay_b'")).toBe(1000)
    expect(s.one("SELECT state FROM orders")).toBe("cancelled")
  })

  it("refunds only what pending and unknown admin refunds leave over", async () => {
    const s = await setup(getDb)
    s.run(
      `INSERT INTO payments (public_id, order_id, payment_method_id, amount, currency, state,
         created_at, updated_at) VALUES ('pay_a', ?, ?, 1000, 'USD', 'settled', ?, ?)`,
      s.order,
      s.payment,
      NOW,
      NOW,
    )
    const payId = s.one("SELECT id FROM payments WHERE public_id = 'pay_a'")
    for (const [publicId, state] of [
      ["ref_p", "pending"],
      ["ref_u", "unknown"],
      ["ref_f", "failed"],
    ]) {
      s.run(
        `INSERT INTO refunds (public_id, payment_id, order_id, amount, currency, state, lines,
           source, created_at, updated_at) VALUES (?, ?, ?, 200, 'USD', ?, '[]', 'admin', ?, ?)`,
        publicId,
        payId,
        s.order,
        state,
        NOW,
        NOW,
      )
    }
    const refund = vi.fn(async (..._args: unknown[]) => ({ ok: true as const }))
    const method = { handler: { refund } as unknown as PaymentHandler, args: {} }
    const result = await cancelOrder(
      { ...s.ctx, now: NOW + 5 },
      { orderPublicId: "ord_st", methodOf: () => method },
    )
    expect(result.failedRefunds).toEqual([])
    expect(result.refunds.map((r) => r.state)).toEqual(["settled"])
    // 1000 - 200 pending - 200 unknown; the failed one no longer counts
    expect(refund.mock.calls[0]?.[2]).toBe(600)
  })
})
