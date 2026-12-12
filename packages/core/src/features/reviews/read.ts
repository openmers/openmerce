import { reviews } from "@openmers/db"
import { and, desc, eq, sql } from "drizzle-orm"
import type { Platform } from "../../platform"
import { type ReviewReply, replyOf } from "./reply"
import { assertReviewsEnabled, liveProductId, REVIEW_LIMITS } from "./reviews"

export type PublicReview = {
  id: string
  rating: number
  title: string | null
  body: string
  displayName: string
  verifiedPurchase: boolean
  locale: string
  createdAt: number
  /** The store's reply; only approved reviews are listed, so only their replies are public. */
  reply: ReviewReply | null
}

/** Approved reviews of a live product, newest first; `cursor` is the last review id of the previous page. */
export async function listProductReviews(
  platform: Pick<Platform, "db">,
  input: { channelId: number; productId: string; cursor?: string | null; limit?: number },
): Promise<{ items: PublicReview[]; nextCursor: string | null }> {
  const db = platform.db
  await assertReviewsEnabled(db)
  const productId = await liveProductId(db, input.channelId, input.productId)
  const limit = Math.min(Math.max(Math.trunc(input.limit ?? 10), 1), REVIEW_LIMITS.page)
  const after = input.cursor
    ? sql`(${reviews.createdAt}, ${reviews.id}) < (SELECT c.created_at, c.id FROM ${reviews} c
        WHERE c.public_id = ${input.cursor} AND c.product_id = ${productId})`
    : undefined
  const rows = await db
    .select({
      id: reviews.publicId,
      rating: reviews.rating,
      title: reviews.title,
      body: reviews.body,
      displayName: reviews.displayName,
      verifiedPurchase: reviews.verifiedPurchase,
      locale: reviews.locale,
      createdAt: reviews.createdAt,
      replyBody: reviews.replyBody,
      repliedAt: reviews.repliedAt,
    })
    .from(reviews)
    .where(and(eq(reviews.productId, productId), eq(reviews.status, "approved"), after))
    .orderBy(desc(reviews.createdAt), desc(reviews.id))
    .limit(limit + 1)
  const items = rows.slice(0, limit).map(({ replyBody, repliedAt, ...r }) => ({
    ...r,
    reply: replyOf({ replyBody, repliedAt }),
  }))
  return { items, nextCursor: rows.length > limit ? (items.at(-1)?.id ?? null) : null }
}

export type RatingSummary = {
  count: number
  average: number | null
  /** Approved review counts for ratings 1..5. */
  histogram: [number, number, number, number, number]
}

/**
 * Rating aggregate over approved reviews.
 * shortcut: computed per read from the product index; move to a stored stats row on the read model
 * (§3) when listings show stars.
 */
export async function getProductRatingSummary(
  platform: Pick<Platform, "db">,
  input: { channelId: number; productId: string },
): Promise<RatingSummary> {
  const db = platform.db
  await assertReviewsEnabled(db)
  const productId = await liveProductId(db, input.channelId, input.productId)
  const rows = await db
    .select({ rating: reviews.rating, n: sql<number>`count(*)` })
    .from(reviews)
    .where(and(eq(reviews.productId, productId), eq(reviews.status, "approved")))
    .groupBy(reviews.rating)
  const histogram: RatingSummary["histogram"] = [0, 0, 0, 0, 0]
  let sum = 0
  for (const row of rows) {
    histogram[row.rating - 1] = row.n
    sum += row.rating * row.n
  }
  const count = histogram.reduce((a, b) => a + b, 0)
  return { count, average: count ? Math.round((sum / count) * 10) / 10 : null, histogram }
}
