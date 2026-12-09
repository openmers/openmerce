import { createAdminUser } from "@openmers/test-utils"
import { afterEach, describe, expect, it } from "vitest"
import {
  admin,
  commerceHarness,
  guestPurchase,
  type Harness,
  NOW,
} from "../../shop/checkout/testHarness"

let adminSeq = 0
let policySeq = 0

const closers: (() => void)[] = []
afterEach(() => {
  for (const close of closers.splice(0)) close()
})

async function addAdmin(h: Harness, permissions: string[]) {
  const code = `note_role_${++adminSeq}`
  const email = `note-${adminSeq}@example.com`
  const password = "note-password-123"
  const created = await createAdminUser(h.sqlite.write, {
    email,
    password,
    role: { code, permissions },
    now: NOW,
  })
  return { id: created.id, email, password }
}

function insertPolicy(h: Harness, adminId: number, condition: unknown) {
  h.run(
    `INSERT INTO access_policies
       (public_id, name, role_id, admin_id, resource, condition, active, created_at, updated_at)
     VALUES (?, 'test', NULL, ?, 'orders', ?, 1, ?, ?)`,
    `pol_note_${String(++policySeq).padStart(6, "0")}`,
    adminId,
    JSON.stringify(condition),
    NOW,
    NOW,
  )
}

async function login(h: Harness, email: string, password: string) {
  const c = h.client()
  expect((await c.call("admin/auth/login", { email, password })).status).toBe(200)
  return c
}

describe("order notes", () => {
  it("adds, trims, lists newest first, pins, edits and soft-deletes", async () => {
    const h = await commerceHarness(closers)
    const { order } = await guestPurchase(h)
    const a = await admin(h)

    expect((await a.call("admin/orders/notes/list", { orderId: order.id })).json.items).toEqual([])
    const first = await a.call("admin/orders/notes/add", { orderId: order.id, body: "  first  " })
    expect(first.status).toBe(200)
    expect(first.json.note).toMatchObject({ body: "first", pinned: false, editedAt: null })
    const second = await a.call("admin/orders/notes/add", { orderId: order.id, body: "second" })

    const listed = await a.call("admin/orders/notes/list", { orderId: order.id })
    expect(listed.json.items.map((n: { body: string }) => n.body)).toEqual(["second", "first"])

    const pinned = await a.call("admin/orders/notes/pin", {
      orderId: order.id,
      id: first.json.note.id,
    })
    expect(pinned.json.note.pinned).toBe(true)
    const afterPin = await a.call("admin/orders/notes/list", { orderId: order.id })
    expect(afterPin.json.items.map((n: { body: string }) => n.body)).toEqual(["first", "second"])

    const edited = await a.call("admin/orders/notes/edit", {
      orderId: order.id,
      id: second.json.note.id,
      body: "second edited",
    })
    expect(edited.status).toBe(200)
    expect(edited.json.note).toMatchObject({ body: "second edited", editedAt: NOW })

    const removed = await a.call("admin/orders/notes/delete", {
      orderId: order.id,
      id: first.json.note.id,
    })
    expect(removed.json).toEqual({ ok: true })
    const left = await a.call("admin/orders/notes/list", { orderId: order.id })
    expect(left.json.items.map((n: { body: string }) => n.body)).toEqual(["second edited"])
    expect(h.one<number>("SELECT deleted_at FROM order_notes WHERE body = 'first'")).toBe(NOW)
    expect(h.one<number>("SELECT count(*) FROM audit_log WHERE entity_type = 'order_note'")).toBe(5)
  })

  it("enforces the 15-minute edit window and author-only editing", async () => {
    const h = await commerceHarness(closers)
    const { order } = await guestPurchase(h)
    const a = await admin(h)
    const old = await a.call("admin/orders/notes/add", { orderId: order.id, body: "old" })
    h.run("UPDATE order_notes SET created_at = ? WHERE id = ?", NOW - 15 * 60_000, old.json.note.id)
    const expired = await a.call("admin/orders/notes/edit", {
      orderId: order.id,
      id: old.json.note.id,
      body: "late",
    })
    expect(expired.status).toBe(409)
    expect(expired.json.code).toBe("EDIT_WINDOW_EXPIRED")

    const added = await a.call("admin/orders/notes/add", { orderId: order.id, body: "mine" })
    const other = await addAdmin(h, ["orders:read", "orders:write"])
    const otherClient = await login(h, other.email, other.password)
    const forbidden = await otherClient.call("admin/orders/notes/edit", {
      orderId: order.id,
      id: added.json.note.id,
      body: "hijack",
    })
    expect(forbidden.status).toBe(403)
    expect(forbidden.json.code).toBe("FORBIDDEN")
    const pinned = await otherClient.call("admin/orders/notes/pin", {
      orderId: order.id,
      id: added.json.note.id,
    })
    expect(pinned.status).toBe(200)
  })

  it("rejects a bad body and hides another order or out-of-scope order as 404", async () => {
    const h = await commerceHarness(closers)
    const owner = await admin(h)
    const hidden = await guestPurchase(h, 1, "hidden@example.com")
    const visible = await guestPurchase(h, 1, "visible@example.com")

    const empty = await owner.call("admin/orders/notes/add", {
      orderId: hidden.order.id,
      body: "  ",
    })
    expect(empty.status).toBe(400)
    const long = await owner.call("admin/orders/notes/add", {
      orderId: hidden.order.id,
      body: "x".repeat(5001),
    })
    expect(long.status).toBe(400)
    const unknown = await owner.call("admin/orders/notes/add", {
      orderId: "ord_missing",
      body: "hello",
    })
    expect(unknown.status).toBe(404)

    const restricted = await addAdmin(h, ["orders:read", "orders:write"])
    h.run(
      "UPDATE orders SET assigned_admin_id = ? WHERE public_id = ?",
      restricted.id,
      visible.order.id,
    )
    insertPolicy(h, restricted.id, { assigned_to: restricted.id })
    const rc = await login(h, restricted.email, restricted.password)
    expect((await rc.call("admin/orders/notes/list", { orderId: visible.order.id })).status).toBe(
      200,
    )
    expect((await rc.call("admin/orders/notes/list", { orderId: hidden.order.id })).status).toBe(
      404,
    )
    expect(
      (
        await rc.call("admin/orders/notes/add", {
          orderId: hidden.order.id,
          body: "sneak",
        })
      ).status,
    ).toBe(404)
  })
})
