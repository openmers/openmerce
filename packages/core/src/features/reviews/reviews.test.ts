import { describe, expect, it } from "vitest"
import { deliveredOrder, NOW, reviewSetup } from "./__testing__/seed"
import { listReviews, moderateReview } from "./moderation"
import { getProductRatingSummary, listProductReviews } from "./read"
import { createReview } from "./reviews"

const admin = { type: "system" } as const

describe("reviews", () => {
  it("reads as missing while the app is disabled", async () => {
    const s = await reviewSetup({ enabled: false })
    const c = s.customer()
    await expect(
      createReview(
        s.platform,
        { customerId: c.id, channelId: s.channelId },
        { productId: s.product.publicId, rating: 5, body: "Great", locale: "en" },
        NOW,
      ),
    ).rejects.toMatchObject({ code: "APP_DISABLED" })
    await expect(
      listProductReviews(s.platform, { channelId: s.channelId, productId: s.product.publicId }),
    ).rejects.toMatchObject({ code: "APP_DISABLED" })
  })

  it("creates one pending review per customer and product with a plain-text body", async () => {
    const s = await reviewSetup()
    const c = s.customer()
    s.conn
      .prepare("UPDATE customers SET first_name = 'Ada', last_name = 'lovelace' WHERE id = ?")
      .run(c.id)
    const author = { customerId: c.id, channelId: s.channelId }
    const input = {
      productId: s.product.publicId,
      rating: 4,
      body: "<b>Nice</b> fit",
      locale: "en",
    }

    const created = await createReview(s.platform, author, input, NOW)
    expect(created).toMatchObject({ status: "pending", verifiedPurchase: false })
    expect(created.id).toMatch(/^rev_/)
    const row = s.conn
      .prepare("SELECT body, display_name, customer_id FROM bia_reviews_reviews")
      .get() as Record<string, unknown>
    expect(row).toEqual({ body: "Nice fit", display_name: "Ada L.", customer_id: c.id })

    await expect(createReview(s.platform, author, input, NOW)).rejects.toMatchObject({
      code: "ALREADY_REVIEWED",
    })
    for (const bad of [{ rating: 0 }, { rating: 4.5 }, { body: "<p> </p>" }, { locale: "" }]) {
      await expect(
        createReview(s.platform, author, { ...input, productId: s.other.publicId, ...bad }, NOW),
      ).rejects.toMatchObject({ code: "INVALID_INPUT" })
    }
    await expect(
      createReview(s.platform, author, { ...input, productId: "prod_missing" }, NOW),
    ).rejects.toMatchObject({ code: "NOT_FOUND" })
  })

  it("enqueues one review.pending event in the insert transaction", async () => {
    const s = await reviewSetup()
    const customer = s.customer()
    const author = { customerId: customer.id, channelId: s.channelId }
    const created = await createReview(
      s.platform,
      author,
      { productId: s.product.publicId, rating: 5, body: "Great", locale: "en" },
      NOW,
    )
    const events = s.conn
      .prepare("SELECT payload FROM outbox WHERE event = 'review.pending'")
      .pluck()
      .all() as string[]
    expect(events).toHaveLength(1)
    expect(JSON.parse(events[0] as string)).toEqual({
      review: created.id,
      channel: s.channelId,
    })
    // The duplicate is rejected as one transaction, so no second event is left behind.
    await expect(
      createReview(
        s.platform,
        author,
        { productId: s.product.publicId, rating: 5, body: "Again", locale: "en" },
        NOW,
      ),
    ).rejects.toMatchObject({ code: "ALREADY_REVIEWED" })
    expect(
      s.conn.prepare("SELECT count(*) FROM outbox WHERE event = 'review.pending'").pluck().get(),
    ).toBe(1)
  })

  it("marks a review of a delivered purchase as verified", async () => {
    const s = await reviewSetup()
    const c = s.customer()
    const lineId = deliveredOrder(s, c.id, s.product.id)
    const created = await createReview(
      s.platform,
      { customerId: c.id, channelId: s.channelId },
      { productId: s.product.publicId, rating: 5, body: "Arrived fine", locale: "en" },
      NOW,
    )
    expect(created.verifiedPurchase).toBe(true)
    expect(s.conn.prepare("SELECT order_line_id FROM bia_reviews_reviews").pluck().get()).toBe(
      lineId,
    )
  })

  it("lists and aggregates approved reviews only, newest first with a cursor", async () => {
    const s = await reviewSetup()
    const ref = { channelId: s.channelId, productId: s.product.publicId }
    const ids: string[] = []
    for (const [i, rating] of [5, 4, 2].entries()) {
      const c = s.customer()
      const { id } = await createReview(
        s.platform,
        { customerId: c.id, channelId: s.channelId },
        { productId: s.product.publicId, rating, body: `Review ${i}`, locale: "en" },
        NOW + i,
      )
      ids.push(id)
    }
    expect((await listProductReviews(s.platform, ref)).items).toEqual([])
    const [first0, , third] = ids as [string, string, string]

    for (const id of ids.slice(0, 2)) {
      const out = await moderateReview(s.platform, {
        reviewId: id,
        status: "approved",
        actor: admin,
        now: NOW,
      })
      expect(out.changed).toBe(true)
    }
    await moderateReview(s.platform, {
      reviewId: third,
      status: "rejected",
      actor: admin,
      now: NOW,
    })
    const again = await moderateReview(s.platform, {
      reviewId: first0,
      status: "approved",
      actor: admin,
      now: NOW,
    })
    expect(again.changed).toBe(false)
    expect(
      s.conn
        .prepare("SELECT count(*) FROM audit_log WHERE action = 'reviews:moderate'")
        .pluck()
        .get(),
    ).toBe(3)

    const first = await listProductReviews(s.platform, { ...ref, limit: 1 })
    expect(first.items.map((r) => r.id)).toEqual([ids[1]])
    const second = await listProductReviews(s.platform, {
      ...ref,
      limit: 1,
      cursor: first.nextCursor,
    })
    expect(second).toMatchObject({ items: [{ id: ids[0], rating: 5 }], nextCursor: null })

    expect(await getProductRatingSummary(s.platform, ref)).toEqual({
      count: 2,
      average: 4.5,
      histogram: [0, 0, 0, 1, 1],
    })
    await expect(
      moderateReview(s.platform, {
        reviewId: "rev_missing",
        status: "approved",
        actor: admin,
        now: NOW,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" })
  })

  it("lists the moderation queue of the channel by status, newest first with a cursor", async () => {
    const s = await reviewSetup()
    const ids: string[] = []
    for (const [i, productId] of [s.product.publicId, s.other.publicId].entries()) {
      const c = s.customer()
      const { id } = await createReview(
        s.platform,
        { customerId: c.id, channelId: s.channelId },
        { productId, rating: 3, body: `Review ${i}`, locale: "en" },
        NOW + i,
      )
      ids.push(id)
    }
    await moderateReview(s.platform, {
      reviewId: ids[0] as string,
      status: "flagged",
      actor: admin,
      now: NOW,
    })
    const page = await listReviews(s.platform, { channelId: s.channelId, limit: 1 })
    expect(page.items).toEqual([
      expect.objectContaining({ id: ids[1], productId: s.other.publicId, status: "pending" }),
    ])
    expect(page.items[0]).not.toHaveProperty("customerId")
    const next = await listReviews(s.platform, {
      channelId: s.channelId,
      limit: 1,
      cursor: page.nextCursor,
    })
    expect(next).toMatchObject({ items: [{ id: ids[0], status: "flagged" }], nextCursor: null })
    const flagged = await listReviews(s.platform, { channelId: s.channelId, status: "flagged" })
    expect(flagged.items.map((r) => r.id)).toEqual([ids[0]])
    // Reviews of products not linked to the channel stay out.
    expect((await listReviews(s.platform, { channelId: s.channelId + 999 })).items).toEqual([])
  })

  it("filters the moderation queue by rating and by product name, title or body text", async () => {
    const s = await reviewSetup()
    s.conn
      .prepare("UPDATE product_translations SET name = 'Velvet 50%_Lamp' WHERE product_id = ?")
      .run(s.product.id)
    const ids: string[] = []
    const rows = [
      { productId: s.product.publicId, rating: 5, title: "Great", body: "Bright light" },
      { productId: s.other.publicId, rating: 2, title: "Meh", body: "Too dim" },
      { productId: s.other.publicId, rating: 5, title: "Sturdy", body: "Solid build" },
    ]
    for (const [i, row] of rows.entries()) {
      const c = s.customer()
      const { id } = await createReview(
        s.platform,
        { customerId: c.id, channelId: s.channelId },
        { ...row, locale: "en" },
        NOW + i,
      )
      ids.push(id)
    }
    const list = async (input: { q?: string; rating?: number }) =>
      (await listReviews(s.platform, { channelId: s.channelId, ...input })).items.map((r) => r.id)
    expect(await list({ rating: 5 })).toEqual([ids[2], ids[0]])
    expect(await list({ q: "velvet" })).toEqual([ids[0]])
    expect(await list({ q: "50%_" })).toEqual([ids[0]])
    expect(await list({ q: "%" })).toEqual([ids[0]])
    expect(await list({ q: "dim" })).toEqual([ids[1]])
    expect(await list({ q: "sturdy" })).toEqual([ids[2]])
    expect(await list({ q: "  " })).toHaveLength(3)
    expect(await list({ q: "great", rating: 2 })).toEqual([])
  })
})
