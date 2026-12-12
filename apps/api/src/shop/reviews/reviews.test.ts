import { insertChannel } from "@openmers/core"
import { createAdminUser } from "@openmers/test-utils"
import { afterEach, describe, expect, it } from "vitest"
import { WHOLESALE } from "../../admin/__testing__/twoChannels"
import { admin, commerceHarness, type Harness, NOW, signedIn } from "../checkout/testHarness"

const closers: (() => void)[] = []
afterEach(() => {
  for (const close of closers.splice(0)) close()
})

const productOf = (h: Harness) =>
  h.one<string>(
    "SELECT p.public_id FROM products p JOIN product_variants v ON v.product_id = p.id WHERE v.public_id = ?",
    h.variant,
  )

const review = { rating: 4, title: "Good", body: "Writes well", displayName: "Ada" }

describe("product reviews API", () => {
  it("answers 404 to everyone until an admin enables it", async () => {
    const h = await commerceHarness(closers)
    const a = await signedIn(h, "a@example.com")
    const productId = productOf(h)
    expect((await h.client().call("shop/reviews/list", { productId })).status).toBe(404)
    expect((await h.client().call("shop/reviews/create", { productId, ...review })).status).toBe(
      404,
    )
    expect((await a.call("shop/reviews/create", { productId, ...review })).status).toBe(404)
    const summaries = await h.client().call("shop/reviews/summaries", { productIds: [productId] })
    expect(summaries.status).toBe(200)
    expect(summaries.json).toEqual({ items: [] })

    const adm = await admin(h)
    expect((await adm.call("admin/reviews/list", {})).status).toBe(404)
    expect((await adm.call("admin/reviews/settings/get", {})).json).toEqual({ enabled: false })
    const on = await adm.call("admin/reviews/settings/update", { enabled: true })
    expect(on.json).toEqual({ enabled: true })
    expect((await h.client().call("shop/reviews/list", { productId })).status).toBe(200)
  })

  it("publishes a customer's review only after approval, without private fields", async () => {
    const h = await commerceHarness(closers)
    const adm = await admin(h)
    await adm.call("admin/reviews/settings/update", { enabled: true })
    const a = await signedIn(h, "a@example.com")
    const productId = productOf(h)

    expect((await h.client().call("shop/reviews/create", { productId, ...review })).status).toBe(
      401,
    )
    const created = await a.call("shop/reviews/create", { productId, ...review })
    expect(created.status).toBe(200)
    expect(created.res.headers.get("cache-control")).toBe("no-store")
    expect(created.json).toMatchObject({ status: "pending", verifiedPurchase: false })
    const id = created.json.id as string
    expect((await a.call("shop/reviews/create", { productId, ...review })).status).toBe(409)
    expect((await a.call("shop/reviews/create", { productId, ...review, rating: 6 })).status).toBe(
      400,
    )

    const empty = await h.client().call("shop/reviews/list", { productId })
    expect(empty.json).toEqual({
      items: [],
      nextCursor: null,
      summary: { count: 0, average: null, histogram: [0, 0, 0, 0, 0] },
    })

    const queue = await adm.call("admin/reviews/list", { status: "pending" })
    expect(queue.json.items).toEqual([
      expect.objectContaining({ id, productId, status: "pending", displayName: "Ada" }),
    ])
    expect(queue.json.items[0]).not.toHaveProperty("customerId")
    // A reply can be written before approval; it goes public with the review.
    const replied = await adm.call("admin/reviews/reply", { id, body: "<p>Thanks!</p>" })
    expect(replied.json).toEqual({ id, reply: { body: "Thanks!", repliedAt: NOW }, changed: true })
    expect((await adm.call("admin/reviews/list", {})).json.items[0].reply).toEqual({
      body: "Thanks!",
      repliedAt: NOW,
    })
    expect((await h.client().call("shop/reviews/list", { productId })).json.items).toEqual([])
    const approved = await adm.call("admin/reviews/moderate", { id, status: "approved" })
    expect(approved.json).toEqual({ id, status: "approved", changed: true })
    expect(
      (await adm.call("admin/reviews/moderate", { id: "rev_x", status: "approved" })).status,
    ).toBe(404)

    const summaries = await h.client().call("shop/reviews/summaries", { productIds: [productId] })
    expect(summaries.json).toEqual({ items: [{ productId, count: 1, average: 4 }] })

    const out = await h.client().call("shop/reviews/list", { productId })
    expect(out.json.summary).toEqual({ count: 1, average: 4, histogram: [0, 0, 0, 1, 0] })
    expect(out.json.items).toEqual([
      {
        id,
        rating: 4,
        title: "Good",
        body: "Writes well",
        displayName: "Ada",
        verifiedPurchase: false,
        locale: "en",
        createdAt: NOW,
        reply: { body: "Thanks!", repliedAt: NOW },
      },
    ])
    expect(JSON.stringify(out.json)).not.toContain("a@example.com")
    expect((await h.client().call("shop/reviews/list", { productId: "prod_x" })).status).toBe(404)
  })

  it("keeps a channel-bound moderator to reviews of products in their channel", async () => {
    const h = await commerceHarness(closers)
    await insertChannel(h.platform, WHOLESALE, NOW)
    const adm = await admin(h)
    await adm.call("admin/reviews/settings/update", { enabled: true })
    const a = await signedIn(h, "a@example.com")
    const productId = productOf(h)
    const id = (await a.call("shop/reviews/create", { productId, ...review })).json.id as string

    const roles = await adm.call("admin/roles/permissions", {})
    expect(roles.json).toContain("reviews:moderate")
    const wholesaleId = h.one<number>("SELECT id FROM channels WHERE code = 'wholesale'")
    await createAdminUser(h.sqlite.write, {
      name: "Moderator",
      email: "mod@example.com",
      password: "moderator-123",
      role: { code: "wholesale_mod", permissions: ["reviews:moderate"], channelId: wholesaleId },
      now: NOW,
    })
    const mod = h.client()
    await mod.call("admin/auth/login", { email: "mod@example.com", password: "moderator-123" })
    const asMod = (path: string, input: unknown) =>
      mod.call(path, input, { "x-openmers-channel": "wholesale" })

    expect((await mod.call("admin/reviews/list", {})).status).toBe(403)
    expect((await asMod("admin/reviews/settings/update", { enabled: false })).status).toBe(403)
    expect((await asMod("admin/reviews/list", {})).json.items).toEqual([])
    expect((await asMod("admin/reviews/moderate", { id, status: "approved" })).status).toBe(404)
    expect((await asMod("admin/reviews/reply", { id, body: "Hi" })).status).toBe(404)

    // Once the product is also sold in the wholesale channel, its moderator sees and moderates it.
    h.run(
      "INSERT INTO product_channels (product_id, channel_id, created_at) SELECT id, ?, ? FROM products WHERE public_id = ?",
      wholesaleId,
      NOW,
      productId,
    )
    expect((await asMod("admin/reviews/list", {})).json.items).toHaveLength(1)
    expect((await asMod("admin/reviews/moderate", { id, status: "approved" })).status).toBe(200)
    expect((await asMod("admin/reviews/reply", { id, body: "Hi" })).status).toBe(200)
  })
})
