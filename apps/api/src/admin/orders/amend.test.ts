import { afterEach, describe, expect, it } from "vitest"
import {
  admin,
  commerceHarness,
  guestPurchase,
  type Harness,
  NOW,
  paidEvent,
  WEBHOOK_SECRET,
} from "../../shop/checkout/testHarness"

let key = 0
const closers: (() => void)[] = []
const closeAll = () => {
  for (const close of closers.splice(0)) close()
}
afterEach(closeAll)

/** An order whose payment is authorized only (nothing is captured yet). */
async function authorizedPurchase(h: Harness, qty = 2) {
  const c = h.client()
  await c.call("shop/cart/addLine", { variant: h.variant, quantity: qty })
  const r = await c.call(
    "shop/checkout/reserve",
    { paymentMethod: "card", email: "amend@example.com" },
    { "idempotency-key": `amend-key-${++key}` },
  )
  const reservation = r.json.reservation as string
  await h.webhook(
    "card",
    await h.fake.request(
      { ...paidEvent(reservation, qty * 1000), captured: false },
      WEBHOOK_SECRET,
    ),
  )
  const back = await c.call("shop/checkout/return", { reservation })
  return back.json.order as { id: string; number: string }
}

function versionOf(h: Harness, orderId: string): number {
  return h.one<number>("SELECT updated_at FROM orders WHERE public_id = ?", orderId)
}

describe("admin order amendment apply", () => {
  it("applies a quantity change, then rejects the same stale version", async () => {
    const h = await commerceHarness(closers)
    const order = await authorizedPurchase(h)
    const a = await admin(h)
    const detail = await a.call("admin/orders/get", { id: order.id })
    const lineId = detail.json.order.lines[0].id as string
    const version = versionOf(h, order.id)

    h.clock.now = NOW + 1_000
    const applied = await a.call("admin/orders/amend", {
      id: order.id,
      expectedVersion: version,
      edits: [{ kind: "quantity", lineId, quantity: 5 }],
    })
    expect(applied.status).toBe(200)
    expect(applied.json.applied).toBe(true)
    expect(applied.json.version).toBe(NOW + 1_000)
    expect(applied.json.preview.totals.after).toEqual({ net: 5000, tax: 0, gross: 5000 })

    const line = h.one<number>("SELECT quantity FROM order_lines WHERE public_id = ?", lineId)
    expect(line).toBe(5)
    expect(h.one<number>("SELECT total_gross FROM orders WHERE public_id = ?", order.id)).toBe(5000)
    expect(h.one<number>("SELECT count(*) FROM audit_log WHERE action = 'orders:amend'")).toBe(1)
    expect(h.one<number>("SELECT count(*) FROM order_events WHERE kind = 'amended'")).toBe(1)
    // two units were reserved at checkout; the amendment reserves three more
    expect(h.one<number>("SELECT reserved FROM stock_levels")).toBe(5)

    const stale = await a.call("admin/orders/amend", {
      id: order.id,
      expectedVersion: version,
      edits: [{ kind: "quantity", lineId, quantity: 6 }],
    })
    expect([stale.status, stale.json.code]).toEqual([409, "CONFLICT"])
  })

  it("adds a line at the current price", async () => {
    const h = await commerceHarness(closers)
    const order = await authorizedPurchase(h, 1)
    const a = await admin(h)
    const version = versionOf(h, order.id)

    h.clock.now = NOW + 1_000
    const applied = await a.call("admin/orders/amend", {
      id: order.id,
      expectedVersion: version,
      edits: [{ kind: "add", variantId: h.variant, quantity: 1 }],
    })
    expect(applied.status).toBe(200)
    expect(applied.json.preview.totals.after).toEqual({ net: 2000, tax: 0, gross: 2000 })
    expect(
      h.one<number>(
        "SELECT count(*) FROM order_lines WHERE order_id = (SELECT id FROM orders WHERE public_id = ?)",
        order.id,
      ),
    ).toBe(2)
    expect(h.one<number>("SELECT total_gross FROM orders WHERE public_id = ?", order.id)).toBe(2000)
  })

  it("refuses completed orders and totals below the captured amount", async () => {
    const h = await commerceHarness(closers)
    const completed = await authorizedPurchase(h)
    const a = await admin(h)
    h.clock.now = NOW + 1_000
    const unpaid = await a.call("admin/orders/transition", { id: completed.id, to: "completed" })
    expect([unpaid.status, unpaid.json.message]).toEqual([
      409,
      "order cannot be completed: it is not fully paid",
    ])
    h.run(
      "UPDATE payments SET state = 'settled' WHERE order_id = (SELECT id FROM orders WHERE public_id = ?)",
      completed.id,
    )
    expect(
      (await a.call("admin/orders/transition", { id: completed.id, to: "completed" })).status,
    ).toBe(200)
    const detail = await a.call("admin/orders/get", { id: completed.id })
    const lineId = detail.json.order.lines[0].id as string
    const blocked = await a.call("admin/orders/amend", {
      id: completed.id,
      expectedVersion: versionOf(h, completed.id),
      edits: [{ kind: "quantity", lineId, quantity: 5 }],
    })
    expect([blocked.status, blocked.json.code]).toEqual([409, "CONFLICT"])

    const paid = await guestPurchase(h, 2)
    h.clock.now = NOW + 2_000
    const paidDetail = await a.call("admin/orders/get", { id: paid.order.id })
    const paidLine = paidDetail.json.order.lines[0].id as string
    const refused = await a.call("admin/orders/amend", {
      id: paid.order.id,
      expectedVersion: versionOf(h, paid.order.id),
      edits: [{ kind: "quantity", lineId: paidLine, quantity: 1 }],
    })
    expect([refused.status, refused.json.code]).toEqual([409, "CONFLICT"])
    expect(refused.json.message).toMatch(/captured/)
  })

  it("requires an admin session", async () => {
    const h = await commerceHarness(closers)
    const order = await authorizedPurchase(h)
    await admin(h)
    const body = {
      id: order.id,
      expectedVersion: versionOf(h, order.id),
      edits: [{ kind: "add", variantId: h.variant, quantity: 1 }],
    }
    expect((await h.client().call("admin/orders/amend", body)).status).toBe(401)
  })
})
