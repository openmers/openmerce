import { afterEach, describe, expect, it } from "vitest"
import {
  admin,
  commerceHarness,
  guestPurchase,
  type Harness,
  NOW,
} from "../../shop/checkout/testHarness"

const closers: (() => void)[] = []
afterEach(() => {
  for (const close of closers.splice(0)) close()
})

/** A return on the order's first line, written directly so the test does not need a delivery. */
function insertReturn(h: Harness, orderId: string, reason: string): string {
  const lineId = h.one<number>(
    "SELECT l.id FROM order_lines l JOIN orders o ON o.id = l.order_id WHERE o.public_id = ?",
    orderId,
  )
  h.run(
    `INSERT INTO returns (public_id, order_id, lines, state, kind, reason, created_at, updated_at)
     VALUES ('ret_label', (SELECT id FROM orders WHERE public_id = ?), ?, 'requested', 'other', ?, ?, ?)`,
    orderId,
    JSON.stringify([{ order_line_id: lineId, quantity: 1, restockable: true }]),
    reason,
    NOW,
    NOW,
  )
  return "ret_label"
}

describe("admin return label", () => {
  it("returns standalone, escaped HTML and writes no document row", async () => {
    const h = await commerceHarness(closers)
    const { order } = await guestPurchase(h)
    const returnId = insertReturn(h, order.id, "<script>alert(1)</script>")
    const a = await admin(h)
    const r = await a.call("admin/documents/returnLabel", { returnId })
    expect(r.status).toBe(200)
    expect(r.json.html).toMatch(/^<!doctype html>/)
    expect(r.json.html).toContain("Return label")
    expect(r.json.html).toContain(order.number)
    expect(r.json.html).toContain("requested")
    expect(r.json.html).not.toContain("<script>")
    expect(r.json.html).toContain("&lt;script&gt;")
    expect(r.json.filename).toBe("return-label-ret_label.html")
    expect(h.one<number>("SELECT COUNT(*) FROM documents")).toBe(0)
  })

  it("an unknown or another channel's return is 404", async () => {
    const h = await commerceHarness(closers)
    const { order } = await guestPurchase(h)
    const returnId = insertReturn(h, order.id, "Too small")
    const a = await admin(h)
    expect((await a.call("admin/documents/returnLabel", { returnId: "ret_none" })).status).toBe(404)
    h.run(
      `INSERT INTO channels (public_id, code, default_currency, currencies, langs, created_at, updated_at)
       VALUES ('chn_2', 'other', 'USD', '["USD"]', '["en"]', ?, ?)`,
      NOW,
      NOW,
    )
    h.run("UPDATE orders SET channel_id = 2 WHERE public_id = ?", order.id)
    expect((await a.call("admin/documents/returnLabel", { returnId })).status).toBe(404)
  })
})
