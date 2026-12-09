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

/** A second admin (setup already created the owner) with one role and no record-level policy. */
async function addAdmin(h: Harness, permissions: string[]) {
  const email = `customer-scope-${++seq}@example.com`
  const password = "scope-password-123"
  await createAdminUser(h.sqlite.write, {
    email,
    password,
    role: { code: `customer_scope_${seq}`, permissions },
    now: NOW,
  })
  return { email, password }
}

async function login(h: Harness, email: string, password: string) {
  const c = h.client()
  expect((await c.call("admin/auth/login", { email, password })).status).toBe(200)
  return c
}

type CustomerRow = { channelId?: number; state?: string; createdAt?: number }

function insertCustomer(h: Harness, email: string, input: CustomerRow = {}) {
  const publicId = `cus_t${++seq}`
  const createdAt = input.createdAt ?? NOW
  const id = h.run(
    `INSERT INTO customers (public_id, email, email_normalized, source, state, created_at, updated_at)
     VALUES (?, ?, ?, 'checkout', ?, ?, ?)`,
    publicId,
    email,
    email.toLowerCase(),
    input.state ?? "active",
    createdAt,
    createdAt,
  )
  if (input.channelId !== undefined) {
    h.run(
      "INSERT INTO customer_channels (customer_id, channel_id, created_at) VALUES (?, ?, ?)",
      id,
      input.channelId,
      createdAt,
    )
  }
  return { id, publicId }
}

describe("admin customers", () => {
  it("lists customers through the channel newest first with search, state and paging", async () => {
    const h = await commerceHarness(closers)
    const a = await admin(h)
    await guestPurchase(h, 1, "alice@example.com")
    await guestPurchase(h, 1, "bob@example.com")
    const aliceId = h.one<number>(
      "SELECT id FROM customers WHERE email_normalized = 'alice@example.com'",
    )
    h.run(
      "UPDATE customers SET first_name = 'Alice', last_name = 'Smith', phone = '+15550001' WHERE id = ?",
      aliceId,
    )
    const carol = insertCustomer(h, "carol@example.com", { channelId: 1, createdAt: NOW - 1000 })
    const hidden = insertCustomer(h, "hidden@example.com", { createdAt: NOW + 1000 })

    const list = await a.call("admin/customers/list", {})
    expect(list.status).toBe(200)
    expect(list.json.items.map((c: { email: string }) => c.email)).toEqual([
      "bob@example.com",
      "alice@example.com",
      "carol@example.com",
    ])
    expect(list.json.items.map((c: { email: string }) => c.email)).not.toContain(
      "hidden@example.com",
    )

    const byEmail = await a.call("admin/customers/list", { q: "alice" })
    expect(byEmail.json.items.map((c: { email: string }) => c.email)).toEqual(["alice@example.com"])
    const byName = await a.call("admin/customers/list", { q: "Smith" })
    expect(byName.json.items.map((c: { email: string }) => c.email)).toEqual(["alice@example.com"])
    const byPhone = await a.call("admin/customers/list", { q: "5550001" })
    expect(byPhone.json.items.map((c: { email: string }) => c.email)).toEqual(["alice@example.com"])
    const wildcard = await a.call("admin/customers/list", { q: "%" })
    expect(wildcard.json.items).toEqual([])

    h.run("UPDATE customers SET state = 'disabled' WHERE id = ?", carol.id)
    const disabled = await a.call("admin/customers/list", { state: "disabled" })
    expect(disabled.json.items.map((c: { id: string }) => c.id)).toEqual([carol.publicId])

    const seen: string[] = []
    let cursor: string | undefined
    for (let page = 0; page < 4; page++) {
      const r = await a.call("admin/customers/list", { limit: 1, cursor })
      expect(r.status).toBe(200)
      seen.push(...r.json.items.map((c: { email: string }) => c.email))
      cursor = r.json.nextCursor ?? undefined
      if (!cursor) break
    }
    expect(seen).toEqual(["bob@example.com", "alice@example.com", "carol@example.com"])
    expect(hidden.publicId).toBeTruthy()
  })

  it("gets the profile with groups, addresses, totals and last orders; outside the channel is 404", async () => {
    const h = await commerceHarness(closers)
    const a = await admin(h)
    const { order } = await guestPurchase(h, 1, "alice@example.com")
    const aliceId = h.one<number>(
      "SELECT id FROM customers WHERE email_normalized = 'alice@example.com'",
    )
    const alice = h.one<string>(
      "SELECT public_id FROM customers WHERE email_normalized = 'alice@example.com'",
    )
    h.run(
      "UPDATE customers SET first_name = 'Alice', last_name = 'Smith', phone = '+15550001' WHERE id = ?",
      aliceId,
    )
    const groupId = h.run(
      `INSERT INTO customer_groups (public_id, name, kind, affects_commerce, created_at, updated_at)
       VALUES ('cgr_test', 'VIP', 'manual', 1, ?, ?)`,
      NOW,
      NOW,
    )
    h.run(
      "INSERT INTO customer_group_members (group_id, customer_id, source, added_at) VALUES (?, ?, 'manual', ?)",
      groupId,
      aliceId,
      NOW,
    )
    h.run(
      `INSERT INTO addresses (public_id, customer_id, address_line1, city, country, created_at, updated_at)
       VALUES ('adr_test', ?, 'One Way', 'Berlin', 'DE', ?, ?)`,
      aliceId,
      NOW,
      NOW,
    )
    const hidden = insertCustomer(h, "hidden@example.com")

    const got = await a.call("admin/customers/get", { id: alice })
    expect(got.status).toBe(200)
    expect(got.json.customer).toMatchObject({
      id: alice,
      email: "alice@example.com",
      firstName: "Alice",
      lastName: "Smith",
      phone: "+15550001",
      state: "active",
      groups: ["VIP"],
      addressCount: 1,
      defaultAddressCount: 0,
      orderCount: 1,
      paidTotal: 1000,
      currency: "USD",
    })
    expect(got.json.customer.lastOrders).toHaveLength(1)
    expect(got.json.customer.lastOrders[0]).toMatchObject({
      id: order.id,
      number: order.number,
      state: "placed",
      totalGross: 1000,
    })

    expect((await a.call("admin/customers/get", { id: hidden.publicId })).status).toBe(404)
  })

  it("requires customers:read", async () => {
    const h = await commerceHarness(closers)
    await admin(h)
    await guestPurchase(h, 1, "alice@example.com")
    const alice = h.one<string>(
      "SELECT public_id FROM customers WHERE email_normalized = 'alice@example.com'",
    )
    const restricted = await addAdmin(h, ["orders:read"])
    const rc = await login(h, restricted.email, restricted.password)

    expect((await rc.call("admin/customers/list", {})).status).toBe(403)
    expect((await rc.call("admin/customers/get", { id: alice })).status).toBe(403)
  })

  it("requires customers:write for notes and tags, while customers:read may list them", async () => {
    const h = await commerceHarness(closers)
    await admin(h)
    await guestPurchase(h, 1, "notes@example.com")
    const id = h.one<string>(
      "SELECT public_id FROM customers WHERE email_normalized = 'notes@example.com'",
    )
    const reader = await addAdmin(h, ["customers:read"])
    const rc = await login(h, reader.email, reader.password)

    expect((await rc.call("admin/customers/notes/list", { customerId: id })).status).toBe(200)
    expect(
      (await rc.call("admin/customers/notes/add", { customerId: id, body: "nope" })).status,
    ).toBe(403)
    expect((await rc.call("admin/customers/tags/add", { customerId: id, tag: "vip" })).status).toBe(
      403,
    )
    expect(
      (await rc.call("admin/customers/tags/remove", { customerId: id, tag: "vip" })).status,
    ).toBe(403)
    expect((await rc.call("admin/customers/notes/list", { customerId: id })).status).toBe(200)
  })
})
