import { describe, expect, it } from "vitest"
import { anonymizeCustomer } from "../customers/admin/anonymizeCustomer"
import { exportCustomerData } from "../customers/export/exportCustomerData"
import { mergeCustomers } from "../customers/merge/mergeCustomers"
import { NOW, reviewSetup } from "./__testing__/seed"
import { createReview } from "./reviews"

type S = Awaited<ReturnType<typeof reviewSetup>>

const review = (s: S, customerId: number, productId: string, body: string) =>
  createReview(
    s.platform,
    { customerId, channelId: s.channelId },
    { productId, rating: 3, body, locale: "en" },
    NOW,
  )

const rows = (s: S) =>
  s.conn
    .prepare("SELECT customer_id, display_name, body FROM bia_reviews_reviews ORDER BY id")
    .all()

describe("reviews and customer data", () => {
  it("merge moves the source's reviews and keeps the keeper's on a shared product", async () => {
    const s = await reviewSetup()
    const keep = s.customer()
    const merge = s.customer()
    await review(s, keep.id, s.product.publicId, "keeper")
    await review(s, merge.id, s.product.publicId, "duplicate")
    await review(s, merge.id, s.other.publicId, "moved")

    await mergeCustomers(s.platform, {
      keepPublicId: keep.publicId,
      mergePublicId: merge.publicId,
      channelId: s.channelId,
    })

    expect(rows(s)).toEqual([
      { customer_id: keep.id, display_name: "Customer", body: "keeper" },
      { customer_id: keep.id, display_name: "Customer", body: "moved" },
    ])
  })

  it("erasure keeps the review text but cuts the customer link and name", async () => {
    const s = await reviewSetup()
    const c = s.customer()
    await review(s, c.id, s.product.publicId, "kept")

    await anonymizeCustomer(s.platform, {
      customerPublicId: c.publicId,
      channelId: s.channelId,
      now: NOW,
    })

    expect(rows(s)).toEqual([{ customer_id: null, display_name: "Anonymous", body: "kept" }])
  })

  it("export lists the customer's own reviews", async () => {
    const s = await reviewSetup()
    const c = s.customer()
    const other = s.customer()
    const { id } = await review(s, c.id, s.product.publicId, "mine")
    await review(s, other.id, s.product.publicId, "theirs")

    const out = await exportCustomerData(s.platform, {
      customerId: c.id,
      channelId: s.channelId,
      now: NOW,
    })

    expect(out?.reviews).toEqual([
      expect.objectContaining({
        id,
        productId: s.product.publicId,
        body: "mine",
        status: "pending",
        verifiedPurchase: false,
      }),
    ])
  })
})
