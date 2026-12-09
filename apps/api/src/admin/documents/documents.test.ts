import { createAdminUser } from "@openmers/test-utils"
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

let seq = 0

/** A non-owner admin with one role, so a missing permission is actually missing. */
async function restrictedAdmin(h: Harness, permissions: string[]) {
  const code = `doc_role_${++seq}`
  const email = `doc-${seq}@example.com`
  const password = "scope-password-123"
  await createAdminUser(h.sqlite.write, {
    email,
    password,
    role: { code, permissions },
    now: NOW,
  })
  const c = h.client()
  const r = await c.call("admin/auth/login", { email, password })
  expect(r.status).toBe(200)
  return c
}

describe("admin documents", () => {
  it("returns standalone HTML for the order", async () => {
    const h = await commerceHarness(closers)
    const { order } = await guestPurchase(h)
    const a = await admin(h)
    const r = await a.call("admin/documents/get", { orderId: order.id, kind: "packing_slip" })
    expect(r.status).toBe(200)
    expect(r.json.html).toMatch(/^<!doctype html>/)
    expect(r.json.html).toContain("Packing slip")
    expect(r.json.filename).toBe(`packing-slip-${order.number}.html`)
  })

  it("another channel's order is 404", async () => {
    const h = await commerceHarness(closers)
    const { order } = await guestPurchase(h)
    const a = await admin(h)
    h.run(
      `INSERT INTO channels (public_id, code, default_currency, currencies, langs, created_at, updated_at)
       VALUES ('chn_2', 'other', 'USD', '["USD"]', '["en"]', ?, ?)`,
      NOW,
      NOW,
    )
    h.run("UPDATE orders SET channel_id = 2 WHERE public_id = ?", order.id)
    const r = await a.call("admin/documents/get", { orderId: order.id, kind: "order_summary" })
    expect(r.status).toBe(404)
  })

  it("an admin without orders:read is refused", async () => {
    const h = await commerceHarness(closers)
    const { order } = await guestPurchase(h)
    await admin(h)
    const c = await restrictedAdmin(h, ["products:read"])
    const r = await c.call("admin/documents/get", { orderId: order.id, kind: "delivery_note" })
    expect(r.status).toBe(403)
  })
})
