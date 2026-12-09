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

type DocRow = { version: number; content_hash: string; r2_key: string }

function docRows(h: Harness): DocRow[] {
  return h.sqlite.read
    .prepare("SELECT version, content_hash, r2_key FROM documents ORDER BY version")
    .all() as DocRow[]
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
    expect(r.json.version).toBe(1)
    expect(docRows(h)).toHaveLength(1)
  })

  it("stores one row and one object when the content is unchanged", async () => {
    const h = await commerceHarness(closers)
    const { order } = await guestPurchase(h)
    const a = await admin(h)
    const call = () => a.call("admin/documents/get", { orderId: order.id, kind: "order_summary" })
    const first = await call()
    const second = await call()
    expect(first.json.version).toBe(1)
    expect(second.json.version).toBe(1)
    const rows = docRows(h)
    expect(rows).toHaveLength(1)
    expect(h.storage.keys()).toEqual([rows[0]?.r2_key])
    expect(rows[0]?.r2_key).toMatch(new RegExp(`^private/documents/${order.id}/order_summary-`))
  })

  it("adds version 2 when the order changes and keeps version 1", async () => {
    const h = await commerceHarness(closers)
    const { order } = await guestPurchase(h)
    const a = await admin(h)
    const call = () => a.call("admin/documents/get", { orderId: order.id, kind: "order_summary" })
    expect((await call()).json.version).toBe(1)
    h.run("UPDATE orders SET number = ? WHERE public_id = ?", "2025-000999", order.id)
    expect((await call()).json.version).toBe(2)
    const rows = docRows(h)
    expect(rows.map((row) => row.version)).toEqual([1, 2])
    expect(rows[0]?.content_hash).not.toBe(rows[1]?.content_hash)
    expect(h.storage.keys()).toEqual(rows.map((row) => row.r2_key))
  })

  it("two concurrent calls for the same content keep one row", async () => {
    const h = await commerceHarness(closers)
    const { order } = await guestPurchase(h)
    const a = await admin(h)
    const call = () => a.call("admin/documents/get", { orderId: order.id, kind: "delivery_note" })
    const [first, second] = await Promise.all([call(), call()])
    expect([first.status, second.status]).toEqual([200, 200])
    expect([first.json.version, second.json.version]).toEqual([1, 1])
    expect(docRows(h)).toHaveLength(1)
  })

  it("an unknown order writes no row", async () => {
    const h = await commerceHarness(closers)
    const a = await admin(h)
    const r = await a.call("admin/documents/get", {
      orderId: "ord_does_not_exist",
      kind: "order_summary",
    })
    expect(r.status).toBe(404)
    expect(docRows(h)).toHaveLength(0)
  })

  it("another channel's order is 404 and writes no row", async () => {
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
    expect(docRows(h)).toHaveLength(0)
  })

  it("an admin without orders:read is refused", async () => {
    const h = await commerceHarness(closers)
    const { order } = await guestPurchase(h)
    await admin(h)
    const c = await restrictedAdmin(h, ["products:read"])
    const r = await c.call("admin/documents/get", { orderId: order.id, kind: "delivery_note" })
    expect(r.status).toBe(403)
    expect(docRows(h)).toHaveLength(0)
  })

  it("batch puts personalized slips first and versions every slip", async () => {
    const h = await commerceHarness(closers)
    const plain = await guestPurchase(h, 1, "plain@example.com")
    const personalized = await guestPurchase(h, 1, "personalized@example.com")
    h.run("UPDATE orders SET has_personalization = 1 WHERE public_id = ?", personalized.order.id)
    h.run(
      "UPDATE order_lines SET personalization = ? WHERE order_id = (SELECT id FROM orders WHERE public_id = ?)",
      JSON.stringify({ name: "Ada" }),
      personalized.order.id,
    )
    const a = await admin(h)
    const r = await a.call("admin/documents/batch", {
      orderIds: [plain.order.id, personalized.order.id],
    })
    expect(r.status).toBe(200)
    expect(r.json.html).toMatch(/^<!doctype html>/)
    expect(r.json.html).toContain('class="personalized">Personalized')
    expect(r.json.html).toContain(personalized.order.number)
    expect(r.json.html).toContain(plain.order.number)
    expect(r.json.html.indexOf(personalized.order.number)).toBeLessThan(
      r.json.html.indexOf(plain.order.number),
    )
    const rows = docRows(h)
    expect(rows).toHaveLength(2)
    expect(rows.map((row) => row.version)).toEqual([1, 1])
  })

  it("batch with an invisible order is 404 and writes nothing", async () => {
    const h = await commerceHarness(closers)
    const visible = await guestPurchase(h, 1, "visible@example.com")
    const foreign = await guestPurchase(h, 1, "foreign@example.com")
    h.run(
      `INSERT INTO channels (public_id, code, default_currency, currencies, langs, created_at, updated_at)
       VALUES ('chn_2', 'other', 'USD', '["USD"]', '["en"]', ?, ?)`,
      NOW,
      NOW,
    )
    h.run("UPDATE orders SET channel_id = 2 WHERE public_id = ?", foreign.order.id)
    const a = await admin(h)
    const r = await a.call("admin/documents/batch", {
      orderIds: [visible.order.id, foreign.order.id],
    })
    expect(r.status).toBe(404)
    expect(docRows(h)).toHaveLength(0)
  })
})
