import { createAdminUser } from "@openmers/test-utils"
import { afterEach, describe, expect, it } from "vitest"
import { admin, commerceHarness, type Harness, NOW } from "../../shop/checkout/testHarness"

let seq = 0
const closers: (() => void)[] = []
afterEach(() => {
  for (const close of closers.splice(0)) close()
})

async function login(h: Harness, permissions: string[]) {
  const email = `tag-admin-${++seq}@example.com`
  const password = "tag-password-123"
  await createAdminUser(h.sqlite.write, {
    email,
    password,
    role: { code: `tag_admin_${seq}`, permissions },
    now: NOW,
  })
  const c = h.client()
  expect((await c.call("admin/auth/login", { email, password })).status).toBe(200)
  return c
}

function seed(h: Harness, publicId: string, tag: string) {
  const channelId = h.one<number>("SELECT id FROM channels WHERE code = 'main'")
  const id = h.run(
    `INSERT INTO customers (public_id, email, email_normalized, source, state, created_at, updated_at)
     VALUES (?, ?, ?, 'checkout', 'active', ?, ?)`,
    publicId,
    `${publicId}@example.com`,
    `${publicId}@example.com`,
    NOW,
    NOW,
  )
  h.run(
    "INSERT INTO customer_channels (customer_id, channel_id, created_at) VALUES (?, ?, ?)",
    id,
    channelId,
    NOW,
  )
  h.run("INSERT INTO customer_tags (customer_id, tag) VALUES (?, ?)", id, tag)
}

describe("admin customer tag rename/list", () => {
  it("lists channel tags with counts and renames them through the API", async () => {
    const h = await commerceHarness(closers)
    const a = await admin(h)
    seed(h, "cus_ta", "vip")
    seed(h, "cus_tb", "vip")

    const list = await a.call("admin/customers/tags/list", {})
    expect(list.status).toBe(200)
    expect(list.json.items).toEqual([{ tag: "vip", customerCount: 2 }])

    const rename = await a.call("admin/customers/tags/rename", { from: "vip", to: "priority" })
    expect(rename.status).toBe(200)
    expect(rename.json).toEqual({ changed: 2, skipped: 0 })
    const after = await a.call("admin/customers/tags/list", {})
    expect(after.json.items).toEqual([{ tag: "priority", customerCount: 2 }])
  })

  it("needs customers:write to rename while customers:read may list", async () => {
    const h = await commerceHarness(closers)
    await admin(h)
    seed(h, "cus_tc", "vip")
    const reader = await login(h, ["customers:read"])

    expect((await reader.call("admin/customers/tags/list", {})).status).toBe(200)
    expect(
      (await reader.call("admin/customers/tags/rename", { from: "vip", to: "priority" })).status,
    ).toBe(403)

    const outsider = await login(h, ["orders:read"])
    expect((await outsider.call("admin/customers/tags/list", {})).status).toBe(403)
  })

  it("bulk adds and removes a tag with counts, needs customers:write and caps at 500", async () => {
    const h = await commerceHarness(closers)
    const a = await admin(h)
    seed(h, "cus_bulk_a", "vip")
    seed(h, "cus_bulk_b", "other")
    const customerIds = ["cus_bulk_a", "cus_bulk_b", "cus_unknown"]

    const added = await a.call("admin/customers/tags/bulk", {
      tag: "VIP",
      action: "add",
      customerIds,
    })
    expect(added.status).toBe(200)
    expect(added.json).toEqual({ changed: 1, unchanged: 1, missing: 1, skipped: 0 })
    const removed = await a.call("admin/customers/tags/bulk", {
      tag: "vip",
      action: "remove",
      customerIds,
    })
    expect(removed.json).toEqual({ changed: 2, unchanged: 0, missing: 1, skipped: 0 })

    const tooMany = Array.from({ length: 501 }, (_, i) => `cus_${i}`)
    const rejected = await a.call("admin/customers/tags/bulk", {
      tag: "vip",
      action: "add",
      customerIds: tooMany,
    })
    expect(rejected.status).toBe(400)

    const reader = await login(h, ["customers:read"])
    const denied = await reader.call("admin/customers/tags/bulk", {
      tag: "vip",
      action: "add",
      customerIds,
    })
    expect(denied.status).toBe(403)
  })
})
