import { describeOnTargets } from "@openmers/test-utils"
import type Database from "better-sqlite3"
import { expect, it } from "vitest"
import { sqlitePlatform } from "../../__testing__/sqlitePlatform"
import { NOW, seed } from "../../fulfillment/__testing__/seed"
import type { PaymentHandler } from "../port/paymentHandler"
import { createRefund } from "./createRefund"
import { syncRefund } from "./syncRefund"

function setup(db: Database.Database) {
  const s = seed(db)
  const methodId = db.prepare("SELECT id FROM payment_methods").pluck().get() as number
  s.run("UPDATE orders SET total_gross = 4000 WHERE id = ?", s.order)
  s.run(
    `INSERT INTO payments (public_id, order_id, payment_method_id, amount, currency, state,
       provider_reference, created_at, updated_at)
     VALUES ('pay_1', ?, ?, 4000, 'USD', 'settled', 'ext_1', ?, ?)`,
    s.order,
    methodId,
    NOW,
    NOW,
  )
  const ctx = { platform: sqlitePlatform(db), now: NOW }
  const one = (query: string) => db.prepare(query).pluck().get()
  const sync = (total: number, eventId: string) =>
    syncRefund(ctx, {
      methodId,
      reference: "ext_1",
      refundedAmount: total,
      currency: "USD",
      providerEventId: eventId,
    })
  // provider whose refund webhook lands before createRefund's step 3
  const refundWith = (onCall: () => Promise<unknown>) =>
    createRefund(ctx, {
      paymentPublicId: "pay_1",
      amount: 1000,
      idempotencyKey: "k1",
      handler: {
        refund: async () => {
          await expect(onCall()).rejects.toMatchObject({
            code: "REFUND_IN_FLIGHT",
            retryable: true,
          })
          return { ok: true as const }
        },
      } as unknown as PaymentHandler,
      args: {},
    })
  return { one, sync, refundWith }
}

describeOnTargets("syncRefund racing createRefund", (getDb) => {
  it("counts the admin refund once when its webhook arrives before step 3", async () => {
    const { one, sync, refundWith } = setup(getDb())
    const outcome = await refundWith(() => sync(1000, "evt_1"))
    expect(outcome.state).toBe("settled")
    // redelivery after step 3: the total already covers it
    expect(await sync(1000, "evt_1")).toEqual({ applied: false })
    expect(one("SELECT refunded_amount FROM payments WHERE public_id = 'pay_1'")).toBe(1000)
    expect(one("SELECT count(*) FROM refunds WHERE state = 'settled'")).toBe(1)
    // the rest stays refundable
    await expect(
      createRefund(
        { platform: sqlitePlatform(getDb()), now: NOW },
        {
          paymentPublicId: "pay_1",
          amount: 3000,
          idempotencyKey: "k2",
          handler: { refund: async () => ({ ok: true }) } as unknown as PaymentHandler,
          args: {},
        },
      ),
    ).resolves.toMatchObject({ state: "settled" })
  })

  it("applies only a refund made elsewhere on redelivery", async () => {
    const { one, sync, refundWith } = setup(getDb())
    // dashboard refund of 500 plus the admin 1000
    await refundWith(() => sync(1500, "evt_1"))
    expect(await sync(1500, "evt_1")).toMatchObject({ applied: true })
    expect(one("SELECT refunded_amount FROM payments WHERE public_id = 'pay_1'")).toBe(1500)
    expect(one("SELECT amount FROM refunds WHERE source = 'provider'")).toBe(500)
  })

  it("does not block syncs on a stale pending row", async () => {
    const { one, sync } = setup(getDb())
    getDb()
      .prepare(
        `INSERT INTO refunds (public_id, payment_id, order_id, amount, currency, state, source,
           idempotency_key, created_at, updated_at)
         SELECT 'ref_old', id, order_id, 1000, 'USD', 'pending', 'admin', 'old', ?, ? FROM payments`,
      )
      .run(NOW - 60 * 60_000, NOW - 60 * 60_000)
    expect(await sync(700, "evt_1")).toMatchObject({ applied: true })
    expect(one("SELECT refunded_amount FROM payments WHERE public_id = 'pay_1'")).toBe(700)
  })
})
