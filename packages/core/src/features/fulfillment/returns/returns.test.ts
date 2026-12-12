import { describeOnTargets } from "@openmers/test-utils"
import type Database from "better-sqlite3"
import { expect, it } from "vitest"
import { sqlitePlatform } from "../../__testing__/sqlitePlatform"
import { NOW, seed } from "../__testing__/seed"
import { approveReturn } from "./approveReturn"
import { getReturn } from "./queries/getReturn"
import { listReturns } from "./queries/listReturns"
import { receiveReturn } from "./receiveReturn"
import { requestReturn } from "./requestReturn"

const DAY = 86_400_000

function setup(getDb: () => Database.Database) {
  const s = seed(getDb())
  const db = getDb()
  const deliveredAt = NOW - DAY
  const fulfillment = s.run(
    `INSERT INTO fulfillments (public_id, order_id, location_id, kind, state, handler_code,
       delivered_at, created_at, updated_at) VALUES ('ful_1', ?, ?, 'physical', 'delivered',
       'manual', ?, ?, ?)`,
    s.order,
    s.location,
    deliveredAt,
    NOW,
    NOW,
  )
  s.run(
    "INSERT INTO fulfillment_lines (fulfillment_id, order_line_id, quantity) VALUES (?, ?, 3)",
    fulfillment,
    s.line,
  )
  const platform = sqlitePlatform(db)
  const ctx = {
    platform,
    now: NOW,
    actor: { type: "admin" as const, id: 1, permissions: new Set<string>() },
    requestId: "req-1",
    channelId: s.channel,
  }
  const one = <T>(query: string, ...args: unknown[]) =>
    db
      .prepare(query)
      .pluck()
      .get(...args) as T
  const linePublicId = one<string>("SELECT public_id FROM order_lines WHERE id = ?", s.line)
  return { s, db, ctx, one, linePublicId }
}

describeOnTargets("returns", (getDb) => {
  it("rejects a quantity above the delivered amount", async () => {
    const { s, ctx, one, linePublicId } = setup(getDb)
    await expect(
      requestReturn(ctx, {
        orderPublicId: one<string>("SELECT public_id FROM orders WHERE id = ?", s.order),
        lines: [{ orderLinePublicId: linePublicId, quantity: 4 }],
        kind: "other",
      }),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" })
  })

  it("rejects a foreign order line", async () => {
    const { s, ctx, one, linePublicId } = setup(getDb)
    const foreign = one<string>("SELECT public_id FROM order_lines WHERE id = ?", s.foreignLine)
    await expect(
      requestReturn(ctx, {
        orderPublicId: one<string>("SELECT public_id FROM orders WHERE id = ?", s.order),
        lines: [{ orderLinePublicId: foreign, quantity: 1 }],
        kind: "other",
      }),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" })
    expect(linePublicId).not.toBe(foreign)
  })

  it("closes the window for withdrawal but not for kind other", async () => {
    const { s, ctx, one, linePublicId } = setup(getDb)
    const orderPublicId = one<string>("SELECT public_id FROM orders WHERE id = ?", s.order)
    getDb()
      .prepare("UPDATE fulfillments SET delivered_at = ? WHERE order_id = ?")
      .run(NOW - 100 * DAY, s.order)
    await expect(
      requestReturn(ctx, {
        orderPublicId,
        lines: [{ orderLinePublicId: linePublicId, quantity: 1 }],
        kind: "withdrawal",
      }),
    ).rejects.toMatchObject({ code: "WINDOW_CLOSED" })
    const other = await requestReturn(ctx, {
      orderPublicId,
      lines: [{ orderLinePublicId: linePublicId, quantity: 1 }],
      kind: "other",
    })
    expect(one<string>("SELECT state FROM returns WHERE public_id = ?", other.publicId)).toBe(
      "requested",
    )
  })

  it("opens a return, audits it and lists it back", async () => {
    const { s, ctx, one, linePublicId } = setup(getDb)
    const orderPublicId = one<string>("SELECT public_id FROM orders WHERE id = ?", s.order)
    const { publicId } = await requestReturn(ctx, {
      orderPublicId,
      lines: [{ orderLinePublicId: linePublicId, quantity: 2 }],
      kind: "withdrawal",
      reason: "changed my mind",
    })
    const view = await getReturn(ctx, publicId)
    expect(view.lines).toEqual([
      { orderLinePublicId: linePublicId, quantity: 2, restockable: true },
    ])
    expect(one<number>("SELECT count(*) FROM audit_log WHERE entity_type = 'return'")).toBe(1)
    expect(one<number>("SELECT count(*) FROM outbox WHERE event = 'return.requested'")).toBe(1)
    const page = await listReturns(ctx, { state: "requested" })
    expect(page.items.map((item) => [item.publicId, item.orderNumber])).toEqual([
      [publicId, "2026-1"],
    ])
  })

  it("a second approve loses the race with CONFLICT", async () => {
    const { s, ctx, one, linePublicId } = setup(getDb)
    const orderPublicId = one<string>("SELECT public_id FROM orders WHERE id = ?", s.order)
    const { publicId } = await requestReturn(ctx, {
      orderPublicId,
      lines: [{ orderLinePublicId: linePublicId, quantity: 1 }],
      kind: "other",
    })
    const results = await Promise.allSettled([
      approveReturn(ctx, { returnPublicId: publicId }),
      approveReturn(ctx, { returnPublicId: publicId }),
    ])
    const rejected = results.filter((r) => r.status === "rejected")
    expect(rejected).toHaveLength(1)
    expect((rejected[0] as PromiseRejectedResult).reason).toMatchObject({ code: "CONFLICT" })
  })

  it("receive restocks the line once, then queues one refund event", async () => {
    const { s, ctx, one, linePublicId } = setup(getDb)
    const orderPublicId = one<string>("SELECT public_id FROM orders WHERE id = ?", s.order)
    const { publicId } = await requestReturn(ctx, {
      orderPublicId,
      lines: [{ orderLinePublicId: linePublicId, quantity: 3 }],
      kind: "other",
    })
    await approveReturn(ctx, { returnPublicId: publicId })
    await receiveReturn(ctx, { returnPublicId: publicId })
    expect(one<number>("SELECT on_hand FROM stock_levels WHERE variant_id = ?", s.variant)).toBe(13)
    expect(one<number>("SELECT sum(units) FROM stock_movements WHERE kind = 'return'")).toBe(3)
    expect(one<number>("SELECT count(*) FROM outbox WHERE event = 'return.refund_requested'")).toBe(
      1,
    )

    await expect(receiveReturn(ctx, { returnPublicId: publicId })).rejects.toMatchObject({
      code: "CONFLICT",
    })
    expect(one<number>("SELECT on_hand FROM stock_levels WHERE variant_id = ?", s.variant)).toBe(13)
  })

  it("restock override keeps on_hand but still queues the refund", async () => {
    const { s, ctx, one, linePublicId } = setup(getDb)
    const orderPublicId = one<string>("SELECT public_id FROM orders WHERE id = ?", s.order)
    const before = one<number>("SELECT on_hand FROM stock_levels WHERE variant_id = ?", s.variant)
    const { publicId } = await requestReturn(ctx, {
      orderPublicId,
      lines: [{ orderLinePublicId: linePublicId, quantity: 2 }],
      kind: "other",
    })
    await approveReturn(ctx, { returnPublicId: publicId })
    await receiveReturn(ctx, {
      returnPublicId: publicId,
      restock: [{ orderLinePublicId: linePublicId, restockable: false }],
    })
    expect(one<number>("SELECT on_hand FROM stock_levels WHERE variant_id = ?", s.variant)).toBe(
      before,
    )
    expect(one<number>("SELECT count(*) FROM outbox WHERE event = 'return.refund_requested'")).toBe(
      1,
    )
  })
})
