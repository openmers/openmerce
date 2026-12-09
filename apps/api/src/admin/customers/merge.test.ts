import { createAdminUser } from "@openmers/test-utils"
import { afterEach, describe, expect, it } from "vitest"
import { admin, commerceHarness, type Harness, NOW } from "../../shop/checkout/testHarness"

let seq = 0

const closers: (() => void)[] = []
afterEach(() => {
  for (const close of closers.splice(0)) close()
})

function insertCustomer(h: Harness, channelId: number) {
  const publicId = `cus_mg${++seq}`
  const email = `merge-${seq}@example.com`
  const id = h.run(
    `INSERT INTO customers (public_id, email, email_normalized, source, state, created_at, updated_at)
     VALUES (?, ?, ?, 'checkout', 'active', ?, ?)`,
    publicId,
    email,
    email,
    NOW,
    NOW,
  )
  h.run(
    "INSERT INTO customer_channels (customer_id, channel_id, created_at) VALUES (?, ?, ?)",
    id,
    channelId,
    NOW,
  )
  return { id, publicId }
}

describe("admin customers merge", () => {
  it("merges once and answers a rerun with 409", async () => {
    const h = await commerceHarness(closers)
    const a = await admin(h)
    const keep = insertCustomer(h, 1)
    const merge = insertCustomer(h, 1)
    h.run("INSERT INTO customer_tags (customer_id, tag) VALUES (?, 'vip')", merge.id)
    const input = { keepId: keep.publicId, mergeId: merge.publicId }

    const result = await a.call("admin/customers/merge", input)
    expect(result.status).toBe(200)
    expect(result.json).toMatchObject({ ok: true, counts: { tags: 1 } })
    expect(h.one<number>("SELECT merged_into FROM customers WHERE id = ?", merge.id)).toBe(keep.id)
    expect((await a.call("admin/customers/merge", input)).status).toBe(409)
  })

  it("requires customers:write", async () => {
    const h = await commerceHarness(closers)
    await admin(h)
    const keep = insertCustomer(h, 1)
    const merge = insertCustomer(h, 1)
    const email = `merge-reader-${++seq}@example.com`
    const password = "scope-password-123"
    await createAdminUser(h.sqlite.write, {
      email,
      password,
      role: { code: `merge_reader_${seq}`, permissions: ["customers:read"] },
      now: NOW,
    })
    const rc = h.client()
    expect((await rc.call("admin/auth/login", { email, password })).status).toBe(200)

    const result = await rc.call("admin/customers/merge", {
      keepId: keep.publicId,
      mergeId: merge.publicId,
    })
    expect(result.status).toBe(403)
    expect(h.one<number | null>("SELECT merged_into FROM customers WHERE id = ?", merge.id)).toBe(
      null,
    )
  })
})
