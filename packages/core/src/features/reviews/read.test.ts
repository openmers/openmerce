import { describe, expect, it } from "vitest"
import { NOW, reviewSetup } from "./__testing__/seed"
import { moderateReview } from "./moderation"
import { getProductRatingSummaries } from "./read"
import { createReview } from "./reviews"

const admin = { type: "system" } as const

describe("getProductRatingSummaries", () => {
  it("batches approved aggregates per product and returns nothing while disabled", async () => {
    const off = await reviewSetup({ enabled: false })
    expect(
      await getProductRatingSummaries(off.platform, {
        channelId: off.channelId,
        productIds: [off.product.publicId],
      }),
    ).toEqual([])

    const s = await reviewSetup()
    const created: { id: string; productId: string }[] = []
    for (const [productId, rating] of [
      [s.product.publicId, 5],
      [s.product.publicId, 4],
      [s.product.publicId, 1],
      [s.other.publicId, 3],
    ] as const) {
      const c = s.customer()
      const { id } = await createReview(
        s.platform,
        { customerId: c.id, channelId: s.channelId },
        { productId, rating, body: "Body", locale: "en" },
        NOW,
      )
      created.push({ id, productId })
    }
    // Approve everything except the one-star review, which must not affect the average.
    for (const [i, review] of created.entries()) {
      await moderateReview(s.platform, {
        reviewId: review.id,
        status: i === 2 ? "rejected" : "approved",
        actor: admin,
        now: NOW,
      })
    }

    expect(
      await getProductRatingSummaries(s.platform, {
        channelId: s.channelId,
        productIds: [s.product.publicId, s.other.publicId, "prod_missing"],
      }),
    ).toEqual([
      { productId: s.product.publicId, count: 2, average: 4.5 },
      { productId: s.other.publicId, count: 1, average: 3 },
    ])
    // A product not sold in the channel has no listing stars, and an empty batch does no work.
    expect(
      await getProductRatingSummaries(s.platform, {
        channelId: s.channelId + 999,
        productIds: [s.product.publicId],
      }),
    ).toEqual([])
    expect(
      await getProductRatingSummaries(s.platform, { channelId: s.channelId, productIds: [] }),
    ).toEqual([])
  })
})
