import { describeOnTargets } from "@openmers/test-utils"
import type Database from "better-sqlite3"
import { expect, it, vi } from "vitest"
import type { OutboxJob } from "../../../jobs/types"
import { sqlitePlatform } from "../../__testing__/sqlitePlatform"
import { NOW, seed } from "../../fulfillment/__testing__/seed"
import { approveReturn, receiveReturn, requestReturn } from "../../fulfillment/returns"
import type { PaymentHandler } from "../port/paymentHandler"
import { createRefund } from "./createRefund"
import { markManualRefund } from "./markManualRefund"
import { createReturnRefundHandler, manualRefundDue } from "./returnRefund"

async function setup(db: Database.Database, paymentState: string) {
  const s = seed(db)
  const fulfillment = s.run(
    `INSERT INTO fulfillments (public_id, order_id, location_id, kind, state, handler_code,
       delivered_at, created_at, updated_at) VALUES ('ful_1', ?, ?, 'physical', 'delivered',
       'manual', ?, ?, ?)`,
    s.order,
    s.location,
    NOW,
    NOW,
    NOW,
  )
  s.run(
    "INSERT INTO fulfillment_lines (fulfillment_id, order_line_id, quantity) VALUES (?, ?, 3)",
    fulfillment,
    s.line,
  )
  const methodId = db.prepare("SELECT id FROM payment_methods").pluck().get() as number
  s.run(
    `INSERT INTO payments (public_id, order_id, payment_method_id, amount, currency, state,
       created_at, updated_at) VALUES ('pay_1', ?, ?, 3600, 'USD', ?, ?, ?)`,
    s.order,
    methodId,
    paymentState,
    NOW,
    NOW,
  )
  const platform = sqlitePlatform(db)
  const ctx = {
    platform,
    now: NOW,
    actor: { type: "admin" as const, id: 1, permissions: new Set<string>() },
    requestId: "req-1",
    channelId: s.channel,
  }
  const one = (query: string, ...args: unknown[]) =>
    db
      .prepare(query)
      .pluck()
      .get(...args)
  // order line: 3 units at unit gross 1200; shipping 500 gross, paid in the 4100 payment
  s.run("UPDATE orders SET shipping_total = 500, total_gross = 4100 WHERE id = ?", s.order)
  s.run("UPDATE payments SET amount = 4100 WHERE public_id = 'pay_1'")
  const refund = vi.fn(async () => ({ ok: true as const }))
  const handler = { refund } as unknown as PaymentHandler
  const run = createReturnRefundHandler(async () => ({
    all: () => [
      { id: methodId, code: "pm", name: "pm", position: 0, handler, args: {}, channelIds: [] },
    ],
  }))
  const receive = async (quantity: number, kind: "withdrawal" | "other") => {
    const { publicId } = await requestReturn(ctx, {
      orderPublicId: String(one("SELECT public_id FROM orders WHERE id = ?", s.order)),
      lines: [
        {
          orderLinePublicId: String(one("SELECT public_id FROM order_lines WHERE id = ?", s.line)),
          quantity,
        },
      ],
      kind,
    })
    await approveReturn(ctx, { returnPublicId: publicId })
    await receiveReturn(ctx, { returnPublicId: publicId })
    const row = db
      .prepare(
        `SELECT id, public_id, payload FROM outbox WHERE event = 'return.refund_requested'
         ORDER BY id DESC LIMIT 1`,
      )
      .get() as { id: number; public_id: string; payload: string }
    const job: OutboxJob = {
      id: row.id,
      publicId: row.public_id,
      kind: "event",
      topic: "return.refund_requested",
      payload: JSON.parse(row.payload),
      appInstallationId: null,
      attempts: 0,
    }
    const amount = () =>
      one("SELECT amount FROM refunds WHERE idempotency_key = ?", `return:${publicId}:pay_1`)
    return { publicId, run: () => run(job, { platform, now: NOW }), amount }
  }
  return { receive, refund, platform, methodId, handler, one }
}

describeOnTargets("return refund job", (getDb) => {
  it("refunds the returned quantities once, even when redelivered", async () => {
    const { receive, refund, one } = await setup(getDb(), "settled")
    const { run, amount } = await receive(2, "other")
    await run()
    await run()
    expect(refund).toHaveBeenCalledTimes(1)
    expect(one("SELECT count(*) FROM refunds")).toBe(1)
    expect(amount()).toBe(2400)
    expect(
      one(
        "SELECT count(*) FROM audit_log WHERE action = 'payments:refund' AND actor_type = 'system'",
      ),
    ).toBe(1)
    expect(one("SELECT refunded_amount FROM payments WHERE public_id = 'pay_1'")).toBe(2400)
  })

  it("refunds nothing when no payment was captured", async () => {
    const { receive, refund, one } = await setup(getDb(), "authorized")
    await (await receive(2, "other")).run()
    expect(refund).not.toHaveBeenCalled()
    expect(one("SELECT count(*) FROM refunds")).toBe(0)
  })

  it("a full withdrawal refunds items and shipping once", async () => {
    const { receive, refund, one } = await setup(getDb(), "settled")
    const { run, amount } = await receive(3, "withdrawal")
    await run()
    await run()
    expect(refund).toHaveBeenCalledTimes(1)
    expect(amount()).toBe(4100)
    expect(one("SELECT refunded_amount FROM payments WHERE public_id = 'pay_1'")).toBe(4100)
  })

  it("a partial withdrawal does not refund shipping", async () => {
    const { receive } = await setup(getDb(), "settled")
    const { run, amount } = await receive(2, "withdrawal")
    await run()
    expect(amount()).toBe(2400)
  })

  it("refunds shipping only on the withdrawal that completes the order", async () => {
    const { receive, one } = await setup(getDb(), "settled")
    const first = await receive(2, "withdrawal")
    await first.run()
    const second = await receive(1, "withdrawal")
    await second.run()
    await first.run()
    await second.run()
    expect(first.amount()).toBe(2400)
    expect(second.amount()).toBe(1700)
    expect(one("SELECT refunded_amount FROM payments WHERE public_id = 'pay_1'")).toBe(4100)
  })

  it("kind other never refunds shipping, even when it completes the order", async () => {
    const { receive } = await setup(getDb(), "settled")
    const { run, amount } = await receive(3, "other")
    await run()
    expect(amount()).toBe(3600)
  })
})

describeOnTargets("manual refund due", (getDb) => {
  const noRefund = { handler: {} as PaymentHandler }

  it("owes the gross of a received return on a method without provider refund", async () => {
    const { receive, platform } = await setup(getDb(), "settled")
    const { publicId } = await receive(2, "other")
    const due = await manualRefundDue(platform, {
      returnPublicId: publicId,
      methodOf: () => noRefund,
    })
    expect(due).toEqual({ paymentPublicId: "pay_1", amount: 2400 })
  })

  it("is null once the manual refund was recorded with the return key", async () => {
    const { receive, platform } = await setup(getDb(), "settled")
    const { publicId } = await receive(2, "other")
    await markManualRefund(
      { platform, now: NOW },
      {
        paymentPublicId: "pay_1",
        amount: 2400,
        idempotencyKey: `return:${publicId}:pay_1`,
      },
    )
    const due = await manualRefundDue(platform, {
      returnPublicId: publicId,
      methodOf: () => noRefund,
    })
    expect(due).toBeNull()
  })

  it("counts an open provider refund against the manual refund cap", async () => {
    const { platform, handler, refund, one } = await setup(getDb(), "settled")
    // provider timeout: the 3000 admin refund stays `unknown` and may still pay out
    refund.mockRejectedValueOnce(new Error("timeout"))
    const ctx = { platform, now: NOW }
    const open = await createRefund(ctx, {
      paymentPublicId: "pay_1",
      amount: 3000,
      idempotencyKey: "adm-1",
      handler,
      args: {},
    })
    expect(open.state).toBe("unknown")
    await expect(
      markManualRefund(ctx, { paymentPublicId: "pay_1", amount: 1101 }),
    ).rejects.toMatchObject({ code: "REFUND_EXCEEDS" })
    await markManualRefund(ctx, { paymentPublicId: "pay_1", amount: 1100 })
    expect(one("SELECT external_refunded_amount FROM payments WHERE public_id = 'pay_1'")).toBe(
      1100,
    )
  })

  it("is null when a refund-capable method covers the return", async () => {
    const { receive, platform, handler } = await setup(getDb(), "settled")
    const { publicId } = await receive(2, "other")
    const due = await manualRefundDue(platform, {
      returnPublicId: publicId,
      methodOf: () => ({ handler }),
    })
    expect(due).toBeNull()
  })

  it("includes shipping only on the withdrawal that completes the order", async () => {
    const { receive, platform } = await setup(getDb(), "settled")
    const first = await receive(2, "withdrawal")
    const second = await receive(1, "withdrawal")
    const method = { methodOf: () => noRefund }
    expect(await manualRefundDue(platform, { returnPublicId: first.publicId, ...method })).toEqual({
      paymentPublicId: "pay_1",
      amount: 2400,
    })
    expect(await manualRefundDue(platform, { returnPublicId: second.publicId, ...method })).toEqual(
      { paymentPublicId: "pay_1", amount: 1700 },
    )
  })
})
