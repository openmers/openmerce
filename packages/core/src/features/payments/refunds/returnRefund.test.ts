import { describeOnTargets } from "@openmers/test-utils"
import type Database from "better-sqlite3"
import { expect, it, vi } from "vitest"
import type { OutboxJob } from "../../../jobs/types"
import { sqlitePlatform } from "../../__testing__/sqlitePlatform"
import { NOW, seed } from "../../fulfillment/__testing__/seed"
import { approveReturn, receiveReturn, requestReturn } from "../../fulfillment/returns"
import type { PaymentHandler } from "../port/paymentHandler"
import { createReturnRefundHandler } from "./returnRefund"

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
  // 2 of the 3 units (unit gross 1200) come back
  const { publicId } = await requestReturn(ctx, {
    orderPublicId: String(one("SELECT public_id FROM orders WHERE id = ?", s.order)),
    lines: [
      {
        orderLinePublicId: String(one("SELECT public_id FROM order_lines WHERE id = ?", s.line)),
        quantity: 2,
      },
    ],
    kind: "other",
  })
  await approveReturn(ctx, { returnPublicId: publicId })
  await receiveReturn(ctx, { returnPublicId: publicId })
  const row = db
    .prepare("SELECT id, public_id, payload FROM outbox WHERE event = 'return.refund_requested'")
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
  const refund = vi.fn(async () => ({ ok: true as const }))
  const handler = { refund } as unknown as PaymentHandler
  const run = createReturnRefundHandler(async () => ({
    all: () => [
      { id: methodId, code: "pm", name: "pm", position: 0, handler, args: {}, channelIds: [] },
    ],
  }))
  return { run: () => run(job, { platform, now: NOW }), refund, one, publicId }
}

describeOnTargets("return refund job", (getDb) => {
  it("refunds the returned quantities once, even when redelivered", async () => {
    const { run, refund, one, publicId } = await setup(getDb(), "settled")
    await run()
    await run()
    expect(refund).toHaveBeenCalledTimes(1)
    expect(one("SELECT count(*) FROM refunds")).toBe(1)
    expect(
      one("SELECT amount FROM refunds WHERE idempotency_key = ?", `return:${publicId}:pay_1`),
    ).toBe(2400)
    expect(one("SELECT refunded_amount FROM payments WHERE public_id = 'pay_1'")).toBe(2400)
  })

  it("refunds nothing when no payment was captured", async () => {
    const { run, refund, one } = await setup(getDb(), "authorized")
    await run()
    expect(refund).not.toHaveBeenCalled()
    expect(one("SELECT count(*) FROM refunds")).toBe(0)
  })
})
