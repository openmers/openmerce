import { describe, expect, it } from "vitest"
import { insertCustomer, insertOrder, NOW, type Setup, setup } from "../merge/__testing__/seed"
import { anonymizeCustomer } from "./anonymizeCustomer"
import { checkAnonymizePreconditions } from "./anonymizePreconditions"

let orderSeq = 0

function addOrder(s: Setup, customerId: number, state: string): number {
  const n = ++orderSeq
  insertOrder(s, s.channelId, customerId, n)
  s.conn.prepare("UPDATE orders SET state = ? WHERE public_id = ?").run(state, `ord_merge${n}`)
  return s.conn
    .prepare("SELECT id FROM orders WHERE public_id = ?")
    .pluck()
    .get(`ord_merge${n}`) as number
}

function addReturn(s: Setup, orderId: number, state: string): void {
  s.conn
    .prepare(
      `INSERT INTO returns (public_id, order_id, lines, state, kind, created_at, updated_at)
       VALUES (?, ?, '[]', ?, 'other', ?, ?)`,
    )
    .run(`ret_pre${++orderSeq}`, orderId, state, NOW, NOW)
}

const customerState = (s: Setup, id: number) =>
  s.conn.prepare("SELECT state FROM customers WHERE id = ?").pluck().get(id) as string

describe("anonymize preconditions", () => {
  it("blocks an open order and refuses the erasure", async () => {
    const s = await setup()
    const c = insertCustomer(s.conn, { channelIds: [s.channelId] })
    addOrder(s, c.id, "placed")

    expect(await checkAnonymizePreconditions(s.platform, c.id)).toEqual({
      openOrders: 1,
      openReturns: 0,
      blockers: ["open_orders"],
    })
    await expect(
      anonymizeCustomer(s.platform, {
        customerPublicId: c.publicId,
        channelId: s.channelId,
        now: NOW,
      }),
    ).rejects.toMatchObject({ code: "ANONYMIZE_BLOCKED" })
    expect(customerState(s, c.id)).toBe("active")
  })

  it("blocks an open return on a completed order", async () => {
    const s = await setup()
    const c = insertCustomer(s.conn, { channelIds: [s.channelId] })
    const orderId = addOrder(s, c.id, "completed")
    addReturn(s, orderId, "requested")

    expect(await checkAnonymizePreconditions(s.platform, c.id)).toEqual({
      openOrders: 0,
      openReturns: 1,
      blockers: ["open_returns"],
    })
    await expect(
      anonymizeCustomer(s.platform, {
        customerPublicId: c.publicId,
        channelId: s.channelId,
        now: NOW,
      }),
    ).rejects.toMatchObject({ code: "ANONYMIZE_BLOCKED" })
    expect(customerState(s, c.id)).toBe("active")
  })

  it("allows erasure when every order and return is closed", async () => {
    const s = await setup()
    const c = insertCustomer(s.conn, { channelIds: [s.channelId] })
    const completed = addOrder(s, c.id, "completed")
    const cancelled = addOrder(s, c.id, "cancelled")
    addReturn(s, completed, "received")
    addReturn(s, cancelled, "rejected")

    expect(await checkAnonymizePreconditions(s.platform, c.id)).toEqual({
      openOrders: 0,
      openReturns: 0,
      blockers: [],
    })
    const result = await anonymizeCustomer(s.platform, {
      customerPublicId: c.publicId,
      channelId: s.channelId,
      now: NOW,
    })
    expect(result).toEqual({ changed: true })
    expect(customerState(s, c.id)).toBe("anonymized")
  })
})
