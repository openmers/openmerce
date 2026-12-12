import { productChannels, products, reviews } from "@openmers/db"
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm"
import type { Platform } from "../../platform"
import { type ReviewReply, replyOf } from "./reply"
import { assertReviewsEnabled, liveProductId, REVIEW_LIMITS } from "./reviews"
import { getReviewsSettings } from "./settings"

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

export type ProductRatingSummary = {
  productId: string
  count: number
  average: number | null
}

/**
 * Rating aggregates for many listing cards in one grouped read over approved reviews.
 * Returns only products with at least one approved review, and nothing while the app is disabled,
 * so a listing never needs a per-product round trip (`getProductRatingSummary` is the single case).
 */
export async function getProductRatingSummaries(
  platform: Pick<Platform, "db">,
  input: { channelId: number; productIds: readonly string[] },
): Promise<ProductRatingSummary[]> {
  const ids = [...new Set(input.productIds.filter((id) => id.length > 0))]
  if (ids.length === 0) return []
  const db = platform.db
  if (!(await getReviewsSettings(db)).enabled) return []
  const rows = await db
    .select({ productId: products.publicId, rating: reviews.rating, n: sql<number>`count(*)` })
    .from(reviews)
    .innerJoin(products, eq(products.id, reviews.productId))
    .innerJoin(
      productChannels,
      and(
        eq(productChannels.productId, products.id),
        eq(productChannels.channelId, input.channelId),
      ),
    )
    .where(
      and(
        inArray(products.publicId, ids),
        eq(products.status, "active"),
        isNull(products.deletedAt),
        eq(reviews.status, "approved"),
      ),
    )
    .groupBy(products.publicId, reviews.rating)
  const totals = new Map<string, { sum: number; count: number }>()
  for (const row of rows) {
    const total = totals.get(row.productId) ?? { sum: 0, count: 0 }
    total.count += row.n
    total.sum += row.rating * row.n
    totals.set(row.productId, total)
  }
  return ids.flatMap((productId) => {
    const total = totals.get(productId)
    if (!total || total.count === 0) return []
    return [
      {
        productId,
        count: total.count,
        average: Math.round((total.sum / total.count) * 10) / 10,
      },
    ]
  })
}
