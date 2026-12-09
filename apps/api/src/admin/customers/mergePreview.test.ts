import { createAdminUser } from "@openmers/test-utils"
import { afterEach, describe, expect, it } from "vitest"
import {
  admin,
  commerceHarness,
  guestPurchase,
  type Harness,
  NOW,
} from "../../shop/checkout/testHarness"

let seq = 0

const closers: (() => void)[] = []
afterEach(() => {
  for (const close of closers.splice(0)) close()
})

async function addAdmin(h: Harness, permissions: string[]) {
  const email = `merge-scope-${++seq}@example.com`
  const password = "scope-password-123"
  await createAdminUser(h.sqlite.write, {
    email,
    password,
    role: { code: `merge_scope_${seq}`, permissions },
    now: NOW,
  })
  return { email, password }
}

async function login(h: Harness, email: string, password: string) {
  const c = h.client()
  expect((await c.call("admin/auth/login", { email, password })).status).toBe(200)
  return c
}

function insertCustomer(h: Harness, email: string, channelId?: number) {
  const publicId = `cus_mp${++seq}`
  const id = h.run(
    `INSERT INTO customers (public_id, email, email_normalized, source, state, created_at, updated_at)
     VALUES (?, ?, ?, 'checkout', 'active', ?, ?)`,
    publicId,
    email,
    email.toLowerCase(),
    NOW,
    NOW,
  )
  if (channelId !== undefined) {
    h.run(
      "INSERT INTO customer_channels (customer_id, channel_id, created_at) VALUES (?, ?, ?)",
      id,
      channelId,
      NOW,
    )
  }
  return { id, publicId }
}

describe("admin customers mergePreview", () => {
  it("returns a read-only report for two channel customers", async () => {
    const h = await commerceHarness(closers)
    const a = await admin(h)
    const { order } = await guestPurchase(h, 1, "alice@example.com")
    const keep = h.one<string>(
      "SELECT public_id FROM customers WHERE email_normalized = 'alice@example.com'",
    )
    const merge = insertCustomer(h, "merge-target@example.com", 1)

    const result = await a.call("admin/customers/mergePreview", {
      keepId: keep,
      mergeId: merge.publicId,
    })
    expect(result.status).toBe(200)
    expect(result.json.keep).toMatchObject({ id: keep, email: "alice@example.com" })
    expect(result.json.merge).toMatchObject({
      id: merge.publicId,
      email: "merge-target@example.com",
    })
    expect(result.json.counts.orders).toBe(0)
    expect(result.json.conflicts.hiddenChannelOrders).toBe(0)
    expect(result.json.canMerge).toBe(true)
    expect(result.json.blockers).toEqual([])
    expect(order.id).toBeTruthy()

    // The preview writes nothing: the source row is still active and not merged.
    expect(h.one<string>("SELECT state FROM customers WHERE public_id = ?", merge.publicId)).toBe(
      "active",
    )
  })

  it("requires customers:read", async () => {
    const h = await commerceHarness(closers)
    await admin(h)
    await guestPurchase(h, 1, "alice@example.com")
    const keep = h.one<string>(
      "SELECT public_id FROM customers WHERE email_normalized = 'alice@example.com'",
    )
    const merge = insertCustomer(h, "merge-denied@example.com", 1)
    const restricted = await addAdmin(h, ["orders:read"])
    const rc = await login(h, restricted.email, restricted.password)

    expect(
      (await rc.call("admin/customers/mergePreview", { keepId: keep, mergeId: merge.publicId }))
        .status,
    ).toBe(403)
  })

  it("maps an out-of-channel customer to 404", async () => {
    const h = await commerceHarness(closers)
    const a = await admin(h)
    await guestPurchase(h, 1, "alice@example.com")
    const keep = h.one<string>(
      "SELECT public_id FROM customers WHERE email_normalized = 'alice@example.com'",
    )
    const hidden = insertCustomer(h, "other-channel@example.com")

    expect(
      (await a.call("admin/customers/mergePreview", { keepId: keep, mergeId: hidden.publicId }))
        .status,
    ).toBe(404)
  })
})
