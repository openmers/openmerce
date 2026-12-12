import {
  productChannels,
  products,
  productTranslations,
  type reviewSources,
  type reviewStatuses,
  reviews,
} from "@openmers/db"
import { and, desc, eq, sql } from "drizzle-orm"
import type { Platform } from "../../platform"
import { type AuditActor, auditStatement } from "../audit"
import { type ReviewReply, replyOf } from "./reply"
import { assertReviewsEnabled, REVIEW_LIMITS, ReviewError } from "./reviews"

export type ReviewStatus = (typeof reviewStatuses)[number]

export type ModerateReviewInput = {
  reviewId: string
  status: ReviewStatus
  actor: AuditActor
  now: number
  requestId?: string
}

/**
 * Admin moderation (§2): any state can move to any other, so a rejected review can be restored and an
 * approved one pulled back. Setting the current status again is a no-op without an audit row.
 */
export async function moderateReview(
  platform: Pick<Platform, "db" | "atomic">,
  input: ModerateReviewInput,
): Promise<{ id: string; status: ReviewStatus; changed: boolean }> {
  const db = platform.db
  await assertReviewsEnabled(db)
  const [row] = await db
    .select({ id: reviews.id, status: reviews.status })
    .from(reviews)
    .where(eq(reviews.publicId, input.reviewId))
    .limit(1)
  if (!row) throw new ReviewError("NOT_FOUND", "review not found")
  if (row.status === input.status) return { id: input.reviewId, status: row.status, changed: false }

  // Guarded on the read status, so a concurrent moderation is not overwritten or audited twice.
  const guard = and(eq(reviews.id, row.id), eq(reviews.status, row.status))
  const [updated] = await platform.atomic([
    db.update(reviews).set({ status: input.status, updatedAt: input.now }).where(guard).toSQL(),
    auditStatement(
      db,
      {
        actor: input.actor,
        action: "reviews:moderate",
        entityType: "review",
        entityPublicId: input.reviewId,
        before: { status: row.status },
        after: { status: input.status },
        requestId: input.requestId,
      },
      input.now,
      sql`EXISTS (SELECT 1 FROM ${reviews} WHERE ${reviews.id} = ${row.id}
        AND ${reviews.status} = ${input.status})`,
    ),
  ])
  if (!updated) throw new ReviewError("CONFLICT", "review changed, reload and retry")
  return { id: input.reviewId, status: input.status, changed: true }
}

export type AdminReview = {
  id: string
  productId: string
  rating: number
  title: string | null
  body: string
  displayName: string
  status: ReviewStatus
  verifiedPurchase: boolean
  locale: string
  source: (typeof reviewSources)[number]
  createdAt: number
  updatedAt: number
  reply: ReviewReply | null
}

/** `%` and `_` in user input are literals; the query always binds them as parameters. */
function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`)
}

/**
 * Moderation queue: reviews of products linked to the channel, newest first, optionally one status,
 * one rating, or a `q` text match on the default product name, review title or body. `cursor` is the last review id of the previous page. The author's customer id is not returned.
 */
export async function listReviews(
  platform: Pick<Platform, "db">,
  input: {
    channelId: number
    status?: ReviewStatus
    q?: string
    rating?: number
    cursor?: string | null
    limit?: number
  },
): Promise<{ items: AdminReview[]; nextCursor: string | null }> {
  const db = platform.db
  await assertReviewsEnabled(db)
  const limit = Math.min(Math.max(Math.trunc(input.limit ?? 20), 1), REVIEW_LIMITS.page)
  const after = input.cursor
    ? sql`(${reviews.createdAt}, ${reviews.id}) < (SELECT c.created_at, c.id FROM ${reviews} c
        WHERE c.public_id = ${input.cursor})`
    : undefined
  const term = input.q?.trim().slice(0, 100)
  const pattern = term ? `%${escapeLike(term)}%` : undefined
  const match = pattern
    ? sql`(${reviews.title} LIKE ${pattern} ESCAPE '\\'
        OR ${reviews.body} LIKE ${pattern} ESCAPE '\\'
        OR EXISTS (SELECT 1 FROM ${productTranslations}
          WHERE ${productTranslations.productId} = ${reviews.productId}
            AND ${productTranslations.channelId} IS NULL
            AND ${productTranslations.name} LIKE ${pattern} ESCAPE '\\'))`
    : undefined
  const rows = await db
    .select({
      id: reviews.publicId,
      productId: products.publicId,
      rating: reviews.rating,
      title: reviews.title,
      body: reviews.body,
      displayName: reviews.displayName,
      status: reviews.status,
      verifiedPurchase: reviews.verifiedPurchase,
      locale: reviews.locale,
      source: reviews.source,
      createdAt: reviews.createdAt,
      updatedAt: reviews.updatedAt,
      replyBody: reviews.replyBody,
      repliedAt: reviews.repliedAt,
    })
    .from(reviews)
    .innerJoin(products, eq(products.id, reviews.productId))
    .innerJoin(
      productChannels,
      and(
        eq(productChannels.productId, reviews.productId),
        eq(productChannels.channelId, input.channelId),
      ),
    )
    .where(
      and(
        input.status ? eq(reviews.status, input.status) : undefined,
        input.rating ? eq(reviews.rating, input.rating) : undefined,
        match,
        after,
      ),
    )
    .orderBy(desc(reviews.createdAt), desc(reviews.id))
    .limit(limit + 1)
  const items = rows.slice(0, limit).map(({ replyBody, repliedAt, ...r }) => ({
    ...r,
    reply: replyOf({ replyBody, repliedAt }),
  }))
  return { items, nextCursor: rows.length > limit ? (items.at(-1)?.id ?? null) : null }
}
