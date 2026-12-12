import { describeOnTargets } from "@openmers/test-utils"
import type Database from "better-sqlite3"
import { expect, it } from "vitest"
import { sqlitePlatform } from "../../__testing__/sqlitePlatform"
import { getOrder } from "../../orders/queries/getOrder"
import { NOW, seed } from "../__testing__/seed"
import { requestReturn } from "./requestReturn"

const DAY = 86_400_000

function setup(getDb: () => Database.Database) {
  const s = seed(getDb())
  const db = getDb()
  const fulfillment = s.run(
    `INSERT INTO fulfillments (public_id, order_id, location_id, kind, state, handler_code,
       delivered_at, created_at, updated_at) VALUES ('ful_ret', ?, ?, 'physical', 'delivered',
       'manual', ?, ?, ?)`,
    s.order,
    s.location,
    NOW - DAY,
    NOW,
    NOW,
  )
  s.run(
    "INSERT INTO fulfillment_lines (fulfillment_id, order_line_id, quantity) VALUES (?, ?, 3)",
    fulfillment,
    s.line,
  )
  const orderPublicId = db
    .prepare("SELECT public_id FROM orders WHERE id = ?")
    .pluck()
    .get(s.order) as string
  const platform = sqlitePlatform(db)
  const addReturn = (state: string, quantity: number) =>
    s.run(
      `INSERT INTO returns (public_id, order_id, lines, state, kind, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'other', ?, ?)`,
      `ret_${state}_${quantity}`,
      s.order,
      JSON.stringify([{ order_line_id: s.line, quantity, restockable: true }]),
      state,
      NOW,
      NOW,
    )
  const returnableOf = async () => {
    const order = await getOrder(platform, { orderPublicId, channelId: s.channel })
    return order?.lines[0]?.returnableQuantity
  }
  return { s, db, platform, orderPublicId, addReturn, returnableOf }
}

describeOnTargets("order line returnable quantity", (getDb) => {
  it("offers the delivered units before any return", async () => {
    const { returnableOf } = setup(getDb)
    expect(await returnableOf()).toBe(3)
  })

  it("subtracts a requested (non-rejected) return", async () => {
    const { addReturn, returnableOf } = setup(getDb)
    addReturn("requested", 2)
    expect(await returnableOf()).toBe(1)
  })

  it("ignores a rejected return", async () => {
    const { addReturn, returnableOf } = setup(getDb)
    addReturn("rejected", 3)
    expect(await returnableOf()).toBe(3)
  })

  it("rejects the second of two interleaved requests for the same units", async () => {
    const { s, db, platform, orderPublicId, returnableOf } = setup(getDb)
    const linePublicId = db
      .prepare("SELECT public_id FROM order_lines WHERE id = ?")
      .pluck()
      .get(s.line) as string
    const input = {
      orderPublicId,
      lines: [{ orderLinePublicId: linePublicId, quantity: 2 }],
      kind: "other" as const,
      byMerchant: true,
    }
    const base = {
      now: NOW,
      actor: { type: "admin" as const, id: 1, permissions: new Set<string>() },
      requestId: "req-1",
      channelId: s.channel,
    }
    // The first request reads (3 returnable), then the second one runs fully before it writes.
    let raced = false
    const racing = {
      ...platform,
      atomic: async (stmts: Parameters<typeof platform.atomic>[0]) => {
        if (!raced) {
          raced = true
          await requestReturn({ ...base, platform }, input)
        }
        return platform.atomic(stmts)
      },
    }
    await expect(requestReturn({ ...base, platform: racing }, input)).rejects.toMatchObject({
      code: "CONFLICT",
    })
    expect(db.prepare("SELECT count(*) FROM returns").pluck().get()).toBe(1)
    expect(await returnableOf()).toBe(1)
  })
})
