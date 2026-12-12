import { createAdminUser } from "@openmers/test-utils"
import { afterEach, describe, expect, it } from "vitest"
import {
  admin,
  commerceHarness,
  type Harness,
  NOW,
  signedIn,
} from "../../shop/checkout/testHarness"

const closers: (() => void)[] = []
afterEach(() => {
  for (const close of closers.splice(0)) close()
})

type Row = {
  actor_type: string
  actor_id: number | null
  entity_public_id: string
  before: string | null
  after: string | null
  request_id: string | null
}

const review = { rating: 4, title: "Good", body: "Writes well", displayName: "Ada" }

/** Reviews enabled, an owner session and `count` pending reviews of the one product. */
async function setup(count: number) {
  const h = await commerceHarness(closers)
  const adm = await admin(h)
  await adm.call("admin/reviews/settings/update", { enabled: true })
  const productId = h.one<string>(
    "SELECT p.public_id FROM products p JOIN product_variants v ON v.product_id = p.id WHERE v.public_id = ?",
    h.variant,
  )
  const ids: string[] = []
  for (let i = 0; i < count; i++) {
    const c = await signedIn(h, `c${i}@example.com`)
    ids.push((await c.call("shop/reviews/create", { productId, ...review })).json.id as string)
  }
  const ownerId = h.one<number>("SELECT id FROM admin_users WHERE email = 'owner@example.com'")
  const rows = (action: string) =>
    h.sqlite.write
      .prepare(
        "SELECT actor_type, actor_id, entity_public_id, before, after, request_id FROM audit_log WHERE action = ? ORDER BY seq",
      )
      .all(action) as Row[]
  return { h, adm, ids, ownerId, rows }
}

/** An all-channel admin whose role lacks `reviews:moderate` and `settings:write`. */
async function reader(h: Harness) {
  await createAdminUser(h.sqlite.write, {
    name: "Reader",
    email: "reader@example.com",
    password: "reader-password-123",
    role: { code: "reader", permissions: ["settings:read", "products:read"] },
    now: NOW,
  })
  const c = h.client()
  await c.call("admin/auth/login", { email: "reader@example.com", password: "reader-password-123" })
  return c
}

describe("admin.reviews routes", () => {
  it("answers 403 to an admin without the moderation or settings permission, writing nothing", async () => {
    const { h, ids, rows } = await setup(1)
    const id = ids[0] as string
    const c = await reader(h)
    const before = rows("settings:write").length

    expect((await c.call("admin/reviews/settings/get", {})).status).toBe(200)
    expect((await c.call("admin/reviews/settings/update", { enabled: false })).status).toBe(403)
    expect((await c.call("admin/reviews/list", {})).status).toBe(403)
    expect((await c.call("admin/reviews/moderate", { id, status: "approved" })).status).toBe(403)
    expect(
      (await c.call("admin/reviews/moderateMany", { ids: [id], status: "approved" })).status,
    ).toBe(403)
    expect((await c.call("admin/reviews/reply", { id, body: "Hi" })).status).toBe(403)

    expect(rows("settings:write")).toHaveLength(before)
    expect(rows("reviews:moderate")).toEqual([])
    expect(rows("reviews:reply")).toEqual([])
    expect(h.one<string>("SELECT status FROM bia_reviews_reviews")).toBe("pending")
  })

  it("bounds moderateMany to 1..100 ids at the contract (BAD_REQUEST)", async () => {
    const { adm, ids, rows } = await setup(1)
    const id = ids[0] as string
    const many = Array.from({ length: 101 }, (_, i) => `rev_${i}`)
    const over = await adm.call("admin/reviews/moderateMany", { ids: many, status: "approved" })
    expect(over.status).toBe(400)
    expect(over.json).toMatchObject({ code: "BAD_REQUEST" })
    const none = await adm.call("admin/reviews/moderateMany", { ids: [], status: "approved" })
    expect(none.status).toBe(400)
    expect(none.json).toMatchObject({ code: "BAD_REQUEST" })
    expect(rows("reviews:moderate")).toEqual([])

    // Exactly 100 (one real, 99 unknown) passes; unknown ids count as missing.
    const edge = [id, ...many.slice(0, 99)]
    const ok = await adm.call("admin/reviews/moderateMany", { ids: edge, status: "approved" })
    expect(ok.status).toBe(200)
    expect(ok.json).toEqual({ changed: 1, unchanged: 0, missing: 99, skipped: 0 })
  })

  it("audits moderate, moderateMany, reply and settings.update as the signed-in admin", async () => {
    const { adm, ids, ownerId, rows } = await setup(3)
    const [a, b, c] = ids as [string, string, string]
    const actor = { actor_type: "admin", actor_id: ownerId }

    await adm.call("admin/reviews/moderate", { id: a, status: "approved" })
    const [single] = rows("reviews:moderate")
    expect(single).toMatchObject({ ...actor, entity_public_id: a })
    expect(JSON.parse(single?.before ?? "")).toEqual({ status: "pending" })
    expect(JSON.parse(single?.after ?? "")).toEqual({ status: "approved" })
    expect(single?.request_id).toBeTruthy()

    // a is already approved: no row; b and c get one row each, duplicates collapse.
    const bulk = await adm.call("admin/reviews/moderateMany", {
      ids: [a, b, c, b],
      status: "approved",
    })
    expect(bulk.json).toEqual({ changed: 2, unchanged: 1, missing: 0, skipped: 0 })
    const moderated = rows("reviews:moderate")
    expect(moderated).toHaveLength(3)
    expect(moderated.slice(1).map((r) => r.entity_public_id)).toEqual([b, c])
    for (const r of moderated.slice(1)) expect(r).toMatchObject(actor)

    await adm.call("admin/reviews/reply", { id: a, body: "Thanks!" })
    const [replied] = rows("reviews:reply")
    expect(replied).toMatchObject({ ...actor, entity_public_id: a })

    await adm.call("admin/reviews/settings/update", { enabled: false })
    const settings = rows("settings:write").filter(
      (r) => r.entity_public_id === "built_in_app:0:reviews.enabled",
    )
    // One row from setup's enable, one from this disable.
    expect(settings).toHaveLength(2)
    expect(settings[1]).toMatchObject(actor)
    expect(JSON.parse(settings[1]?.after ?? "")).toMatchObject({ value: false })
  })
})
