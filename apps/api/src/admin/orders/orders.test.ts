import { listOrdersQuery, runMaintenanceOnce } from "@openmers/core"
import { assertNoFullScan, createAdminUser } from "@openmers/test-utils"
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

/** A second admin (setup already created the owner) with one role and no record-level policy yet. */
async function addAdmin(h: Harness, permissions: string[]) {
  const code = `scope_role_${++adminSeq}`
  const email = `scope-${adminSeq}@example.com`
  const password = "scope-password-123"
  const created = await createAdminUser(h.sqlite.write, {
    email,
    password,
    role: { code, permissions },
    now: NOW,
  })
  const roleId = h.one<number>("SELECT id FROM roles WHERE code = ?", code)
  return { id: created.id, roleId, email, password }
}

function insertPolicy(
  h: Harness,
  target: { adminId?: number; roleId?: number },
  resource: string,
  condition: unknown,
  active = 1,
) {
  h.run(
    `INSERT INTO access_policies
       (public_id, name, role_id, admin_id, resource, condition, active, created_at, updated_at)
     VALUES (?, 'test', ?, ?, ?, ?, ?, ?, ?)`,
    `pol_${String(++policySeq).padStart(10, "0")}`,
    target.roleId ?? null,
    target.adminId ?? null,
    resource,
    JSON.stringify(condition),
    active,
    NOW,
    NOW,
  )
}

async function login(h: Harness, email: string, password: string) {
  const c = h.client()
  expect((await c.call("admin/auth/login", { email, password })).status).toBe(200)
  return c
}

const closers: (() => void)[] = []
afterEach(() => {
  for (const close of closers.splice(0)) close()
})

describe("admin orders and payments", () => {
  it("lists and gets orders; a refund can never exceed the payment", async () => {
    const h = await commerceHarness(closers)
    const { order } = await guestPurchase(h)
    const a = await admin(h)
    const list = await a.call("admin/orders/list", {})
    expect(list.status).toBe(200)
    expect(list.json.items.map((o: { id: string }) => o.id)).toEqual([order.id])
    expect(list.json.items[0]).toMatchObject({ stockException: false })
    const got = await a.call("admin/orders/get", { id: order.id })
    const payment = got.json.order.payments[0].id as string
    expect(got.json.order.payments[0]).toMatchObject({ amount: 1000, state: "settled" })

    const refund = (amount: number, key: string) =>
      a.call("admin/payments/refund", { id: payment, amount, idempotencyKey: key })
    expect((await refund(600, "refund-key-1")).json).toMatchObject({ state: "settled" })
    const over = await refund(500, "refund-key-2")
    expect(over.status).toBe(409)
    expect(over.json.code).toBe("REFUND_EXCEEDS")
    expect(h.fake.refundCalls.map((c) => c.amount)).toEqual([600])
    expect(h.one<number>("SELECT count(*) FROM audit_log WHERE action = 'payments:refund'")).toBe(1)
    expect((await h.client().call("admin/orders/get", { id: order.id })).status).toBe(401)
  })

  it("cancels an unfulfilled order: stock returns and the payment is refunded", async () => {
    const h = await commerceHarness(closers)
    const { order } = await guestPurchase(h, 2)
    const a = await admin(h)
    const r = await a.call("admin/orders/cancel", { id: order.id, reason: "customer asked" })
    expect(r.status).toBe(200)
    expect(r.json.refunds).toHaveLength(1)
    expect(h.one<string>("SELECT state FROM orders")).toBe("cancelled")
    expect(h.one<number>("SELECT reserved FROM stock_levels")).toBe(0)
    expect(h.fake.refundCalls.map((c) => c.amount)).toEqual([2000])
    expect(r.json.failedRefunds).toEqual([])
    expect((await a.call("admin/orders/cancel", { id: order.id })).status).toBe(409)
  })

  it("still cancels when a refund cannot be started and reports it", async () => {
    const h = await commerceHarness(closers)
    const { order } = await guestPurchase(h)
    const a = await admin(h)
    h.run(
      `CREATE TRIGGER no_refunds BEFORE INSERT ON refunds BEGIN SELECT RAISE(ABORT, 'refunds locked'); END`,
    )
    const r = await a.call("admin/orders/cancel", { id: order.id })
    expect(r.status).toBe(200)
    expect(r.json.refunds).toEqual([])
    expect(r.json.failedRefunds).toEqual([
      {
        paymentId: expect.stringMatching(/^pay_/),
        error: expect.stringContaining("refunds locked"),
      },
    ])
    expect(h.one<string>("SELECT state FROM orders")).toBe("cancelled")
    expect(h.fake.refundCalls).toEqual([])
  })

  it("an expired manual reservation is swept and its stock returns", async () => {
    const h = await commerceHarness(closers)
    const c = h.client()
    await c.call("shop/cart/addLine", { variant: h.variant, quantity: 2 })
    const r = await c.call(
      "shop/checkout/reserve",
      { paymentMethod: "bank", email: "bank@example.com" },
      { "idempotency-key": "bank-key-0001" },
    )
    expect(r.json.next).toMatchObject({ kind: "pending" })
    expect(h.one<number>("SELECT reserved FROM stock_levels")).toBe(2)
    const payments = (await h.commerce.get(NOW)).payments
    await runMaintenanceOnce(h.platform, { now: NOW + 30 * 60_000, payments })
    expect(h.one<number>("SELECT reserved FROM stock_levels")).toBe(2)
    await runMaintenanceOnce(h.platform, { now: NOW + 2 * 3_600_000, payments })
    expect(h.one<string>("SELECT status FROM checkout_reservations")).toBe("expired")
    expect(h.one<number>("SELECT reserved FROM stock_levels")).toBe(0)
    expect(h.one<number>("SELECT count(*) FROM orders")).toBe(0)
  })

  it("order list queries use indexes (no full scan)", async () => {
    const h = await commerceHarness(closers)
    const cursor = Buffer.from(JSON.stringify([NOW, 5])).toString("base64url")
    for (const input of [
      { channelId: 1 },
      { channelId: 1, cursor },
      { channelId: 1, customerId: 1, cursor },
      { channelId: 1, state: "placed" as const },
    ]) {
      assertNoFullScan(h.sqlite.write, listOrdersQuery(input))
    }
  })
})

describe("admin order access policies", () => {
  it("a restricted admin sees only in-scope orders in list, detail and cursor pages", async () => {
    const h = await commerceHarness(closers)
    const owner = await admin(h)
    const orders: { id: string }[] = []
    for (const email of ["a@example.com", "b@example.com", "c@example.com", "d@example.com"]) {
      orders.push((await guestPurchase(h, 1, email)).order)
    }
    const restricted = await addAdmin(h, ["orders:read"])
    for (const order of orders.slice(0, 2)) {
      h.run("UPDATE orders SET assigned_admin_id = ? WHERE public_id = ?", restricted.id, order.id)
    }
    insertPolicy(h, { adminId: restricted.id }, "orders", { assigned_to: restricted.id })
    const rc = await login(h, restricted.email, restricted.password)

    const first = await rc.call("admin/orders/list", { limit: 1 })
    expect(first.status).toBe(200)
    expect(first.json.items).toHaveLength(1)
    expect(first.json.nextCursor).not.toBeNull()
    const second = await rc.call("admin/orders/list", {
      limit: 1,
      cursor: first.json.nextCursor,
    })
    const visible = [...first.json.items, ...second.json.items].map((o: { id: string }) => o.id)
    expect(visible.sort()).toEqual(
      orders
        .slice(0, 2)
        .map((o) => o.id)
        .sort(),
    )
    expect(second.json.nextCursor).toBeNull()

    expect((await rc.call("admin/orders/get", { id: orders[0]?.id })).status).toBe(200)
    expect((await rc.call("admin/orders/get", { id: orders[2]?.id })).status).toBe(404)
    expect((await owner.call("admin/orders/list", { limit: 100 })).json.items).toHaveLength(4)
  })

  it("a restricted admin cannot change an out-of-scope order, its payment or fulfillment", async () => {
    const h = await commerceHarness(closers)
    const owner = await admin(h)
    const { order } = await guestPurchase(h, 1, "hidden@example.com")
    const detail = await owner.call("admin/orders/get", { id: order.id })
    const line = detail.json.order.lines[0].id
    h.run("UPDATE order_lines SET fulfillment_type = 'physical'")
    const made = await owner.call("admin/fulfillments/create", {
      orderId: order.id,
      lines: [{ orderLineId: line, quantity: 1 }],
    })
    expect([made.status, made.json]).toEqual([200, { id: expect.any(String) }])
    const restricted = await addAdmin(h, ["orders:read", "orders:write"])
    insertPolicy(h, { adminId: restricted.id }, "orders", { assigned_to: restricted.id })
    const rc = await login(h, restricted.email, restricted.password)

    const calls: [string, Record<string, unknown>][] = [
      ["admin/orders/transition", { id: order.id, to: "completed" }],
      ["admin/orders/cancel", { id: order.id, reason: "x" }],
      ["admin/fulfillments/markShipped", { id: made.json.id }],
      ["admin/fulfillments/markDelivered", { id: made.json.id }],
      ["admin/fulfillments/cancel", { id: made.json.id }],
      ["admin/payments/capture", { id: detail.json.order.payments[0].id }],
      [
        "admin/payments/refund",
        { id: detail.json.order.payments[0].id, amount: 100, idempotencyKey: "scope-refund-1" },
      ],
    ]
    for (const [path, input] of calls) {
      expect([path, (await rc.call(path, input)).status]).toEqual([path, 404])
    }
    expect(h.one<string>("SELECT state FROM fulfillments")).toBe("pending")
  })

  it("ANDs two policies and fails closed when a stored condition is malformed", async () => {
    const h = await commerceHarness(closers)
    await admin(h)
    const { order } = await guestPurchase(h)
    const both = await addAdmin(h, ["orders:read"])
    h.run("UPDATE orders SET assigned_admin_id = ? WHERE public_id = ?", both.id, order.id)
    insertPolicy(h, { adminId: both.id }, "orders", { assigned_to: both.id })
    insertPolicy(h, { roleId: both.roleId }, "orders", { channel_id: 999 })
    const bothClient = await login(h, both.email, both.password)
    expect((await bothClient.call("admin/orders/list", { limit: 100 })).json.items).toEqual([])
    expect((await bothClient.call("admin/orders/get", { id: order.id })).status).toBe(404)

    const broken = await addAdmin(h, ["orders:read"])
    h.run("UPDATE orders SET assigned_admin_id = ? WHERE public_id = ?", broken.id, order.id)
    insertPolicy(h, { adminId: broken.id }, "orders", { email: "a@b.c" })
    const brokenClient = await login(h, broken.email, broken.password)
    expect((await brokenClient.call("admin/orders/list", { limit: 100 })).json.items).toEqual([])
    expect((await brokenClient.call("admin/orders/get", { id: order.id })).status).toBe(404)
  })
})
