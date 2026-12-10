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

async function addAdmin(h: Harness, permissions: string[]) {
  const code = `amend_role_${++adminSeq}`
  const email = `amend-${adminSeq}@example.com`
  const password = "amend-password-123"
  await createAdminUser(h.sqlite.write, {
    email,
    password,
    role: { code, permissions },
    now: NOW,
  })
  return { email, password }
}

function insertPolicy(h: Harness, adminId: number, resource: string, condition: unknown) {
  h.run(
    `INSERT INTO access_policies
       (public_id, name, role_id, admin_id, resource, condition, active, created_at, updated_at)
     VALUES (?, 'test', NULL, ?, ?, ?, 1, ?, ?)`,
    `pol_${String(++policySeq).padStart(10, "0")}`,
    adminId,
    resource,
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

const closers: (() => void)[] = []
afterEach(() => {
  for (const close of closers.splice(0)) close()
})

describe("admin order amendment preview", () => {
  it("previews a quantity change and an added line at the current price", async () => {
    const h = await commerceHarness(closers)
    const { order } = await guestPurchase(h, 2)
    const a = await admin(h)
    const detail = await a.call("admin/orders/get", { id: order.id })
    const lineId = detail.json.order.lines[0].id as string

    const changed = await a.call("admin/orders/amendPreview", {
      id: order.id,
      edits: [{ kind: "quantity", lineId, quantity: 5 }],
    })
    expect(changed.status).toBe(200)
    expect(changed.json.blockers).toEqual([])
    expect(changed.json.totals.before).toEqual({ net: 2000, tax: 0, gross: 2000 })
    expect(changed.json.totals.after).toEqual({ net: 5000, tax: 0, gross: 5000 })
    expect(changed.json.stockDelta).toEqual([{ variantId: h.variant, units: 3 }])
    expect(changed.json.lines[0]).toMatchObject({ change: "increased" })

    const added = await a.call("admin/orders/amendPreview", {
      id: order.id,
      edits: [{ kind: "add", variantId: h.variant, quantity: 1 }],
    })
    expect(added.status).toBe(200)
    expect(added.json.lines.some((line: { change: string }) => line.change === "added")).toBe(true)
    expect(added.json.totals.after).toEqual({ net: 3000, tax: 0, gross: 3000 })
    expect(added.json.stockDelta).toEqual([{ variantId: h.variant, units: 1 }])
  })

  it("reports a completed order as blocked", async () => {
    const h = await commerceHarness(closers)
    const { order } = await guestPurchase(h)
    const a = await admin(h)
    const detail = await a.call("admin/orders/get", { id: order.id })
    const lineId = detail.json.order.lines[0].id as string
    expect(
      (await a.call("admin/orders/transition", { id: order.id, to: "completed" })).status,
    ).toBe(200)
    const preview = await a.call("admin/orders/amendPreview", {
      id: order.id,
      edits: [{ kind: "remove", lineId }],
    })
    expect(preview.status).toBe(200)
    expect(preview.json.blockers).toEqual([{ code: "ORDER_NOT_PLACED", state: "completed" }])
  })

  it("requires orders:write and the record-level scope", async () => {
    const h = await commerceHarness(closers)
    const { order } = await guestPurchase(h)
    const a = await admin(h)
    const detail = await a.call("admin/orders/get", { id: order.id })
    const lineId = detail.json.order.lines[0].id as string
    const body = { id: order.id, edits: [{ kind: "remove", lineId }] }

    expect((await h.client().call("admin/orders/amendPreview", body)).status).toBe(401)

    const reader = await addAdmin(h, ["orders:read"])
    const rc = await login(h, reader.email, reader.password)
    expect((await rc.call("admin/orders/amendPreview", body)).status).toBe(403)

    const writer = await addAdmin(h, ["orders:read", "orders:write"])
    const writerId = h.one<number>("SELECT id FROM admin_users WHERE email = ?", writer.email)
    insertPolicy(h, writerId, "orders", { assigned_to: 999_999 })
    const wc = await login(h, writer.email, writer.password)
    const scoped = await wc.call("admin/orders/amendPreview", body)
    expect([scoped.status, scoped.json.code]).toEqual([404, "NOT_FOUND"])
  })
})
