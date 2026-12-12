import { describe, expect, it } from "vitest"
import { NOW, reviewSetup } from "./__testing__/seed"
import { BULK_MODERATE_MAX_REVIEWS, moderateReviews } from "./bulk"
import { moderateReview } from "./moderation"
import { createReview } from "./reviews"

const actor = { type: "system" } as const

describe("moderateReviews", () => {
  it("moderates many reviews, skipping unchanged and unknown ones, with one audit row per change", async () => {
    const s = await reviewSetup()
    const ids: string[] = []
    for (let i = 0; i < 3; i++) {
      const c = s.customer()
      const { id } = await createReview(
        s.platform,
        { customerId: c.id, channelId: s.channelId },
        { productId: s.product.publicId, rating: 4, body: "Fine", locale: "en" },
        NOW,
      )
      ids.push(id)
    }
    const [a = "", b = "", c = ""] = ids
    await moderateReview(s.platform, { reviewId: c, status: "approved", actor, now: NOW })

    const out = await moderateReviews(s.platform, {
      reviewIds: [a, b, b, c, "rev_missing"],
      status: "approved",
      actor,
      now: NOW + 1,
    })
    expect(out).toEqual({ changed: 2, unchanged: 1, missing: 1, skipped: 0 })
    expect(
      s.conn
        .prepare("SELECT count(*) FROM bia_reviews_reviews WHERE status = 'approved'")
        .pluck()
        .get(),
    ).toBe(3)
    expect(
      s.conn
        .prepare("SELECT count(*) FROM audit_log WHERE action = 'reviews:moderate'")
        .pluck()
        .get(),
    ).toBe(3)
  })

  it("rejects an empty or oversized id list", async () => {
    const s = await reviewSetup()
    const base = { status: "rejected", actor, now: NOW } as const
    await expect(moderateReviews(s.platform, { ...base, reviewIds: [] })).rejects.toMatchObject({
      code: "INVALID_INPUT",
    })
    const tooMany = Array.from({ length: BULK_MODERATE_MAX_REVIEWS + 1 }, (_, i) => `rev_${i}`)
    await expect(
      moderateReviews(s.platform, { ...base, reviewIds: tooMany }),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" })
  })
})
