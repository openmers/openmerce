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
  const code = `step_role_${++adminSeq}`
  const email = `step-${adminSeq}@example.com`
  const password = "step-password-123"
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
    `pol_step_${String(++policySeq).padStart(6, "0")}`,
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

function insertOutbox(
  h: Harness,
  publicId: string,
  event: string,
  payload: object,
  over: { status?: string; attempts?: number; lastError?: string | null; at?: number } = {},
) {
  h.run(
    `INSERT INTO outbox (public_id, kind, event, payload, status, attempts, priority,
       next_attempt_at, last_error, created_at, updated_at)
     VALUES (?, 'invoice', ?, ?, ?, ?, 1, ?, ?, ?, ?)`,
    publicId,
    event,
    JSON.stringify(payload),
    over.status ?? "pending",
    over.attempts ?? 0,
    over.at ?? NOW,
    over.lastError ?? null,
    over.at ?? NOW,
    over.at ?? NOW,
  )
}

describe("admin order steps", () => {
  it("lists outbox rows of the order without payload bodies", async () => {
    const h = await commerceHarness(closers)
    const { order } = await guestPurchase(h)
    h.run("DELETE FROM outbox")
    insertOutbox(h, "evt_step1", "order.placed", { order: order.id })
    insertOutbox(h, "evt_step2", "invoice.issue", {
      order: order.id,
      token: "secret-token",
      email: "buyer@example.com",
    })

    const a = await admin(h)
    const listed = await a.call("admin/orders/steps", { id: order.id })
    expect(listed.status).toBe(200)
    expect(listed.json.items.map((s: { topic: string }) => s.topic)).toEqual([
      "order.placed",
      "invoice.issue",
    ])
    expect(listed.json.items[0]).toMatchObject({
      id: "evt_step1",
      status: "pending",
      attempts: 0,
      lastError: null,
    })
    const body = JSON.stringify(listed.json)
    expect(body).not.toContain("secret-token")
    expect(body).not.toContain("buyer@example.com")
    expect(body).not.toContain("payload")
  })

  it("needs orders:read and hides an order outside the admin's policy", async () => {
    const h = await commerceHarness(closers)
    await admin(h)
    const { order } = await guestPurchase(h)
    insertOutbox(h, "evt_step1", "order.placed", { order: order.id })

    const writer = await addAdmin(h, ["orders:write"])
    const writerClient = await login(h, writer.email, writer.password)
    const forbidden = await writerClient.call("admin/orders/steps", { id: order.id })
    expect([forbidden.status, forbidden.json.code]).toEqual([403, "FORBIDDEN"])

    const reader = await addAdmin(h, ["orders:read"])
    insertPolicy(h, reader.id, { assigned_to: reader.id })
    const readerClient = await login(h, reader.email, reader.password)
    expect((await readerClient.call("admin/orders/steps", { id: order.id })).status).toBe(404)
  })

  it("unknown order is 404", async () => {
    const h = await commerceHarness(closers)
    const a = await admin(h)
    expect((await a.call("admin/orders/steps", { id: "ord_missing" })).status).toBe(404)
  })
})
