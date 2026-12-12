import { reviews } from "@openmers/db"
import { and, eq, sql } from "drizzle-orm"
import type { Platform } from "../../platform"
import { type AuditActor, auditStatement } from "../audit"
import { assertReviewsEnabled, plain, REVIEW_LIMITS, ReviewError } from "./reviews"

export type ReviewReply = { body: string; repliedAt: number }

/** Store reply of a selected row, or null when there is none. */
export function replyOf(row: { replyBody: string | null; repliedAt: number | null }) {
  return row.replyBody != null && row.repliedAt != null
    ? { body: row.replyBody, repliedAt: row.repliedAt }
    : null
}

export type ReplyToReviewInput = {
  reviewId: string
  /** Plain text; an empty reply (after HTML is stripped) removes the existing one. */
  body: string
  actor: AuditActor
  now: number
  requestId?: string
}

/**
 * Sets, edits or clears the single store reply of a review (§2). Allowed in any status; the shop list
 * only returns approved reviews, so a reply becomes public with its review. Writing the same text
 * again is a no-op without an audit row.
 */
export async function replyToReview(
  platform: Pick<Platform, "db" | "atomic">,
  input: ReplyToReviewInput,
): Promise<{ id: string; reply: ReviewReply | null; changed: boolean }> {
  const db = platform.db
  await assertReviewsEnabled(db)
  const body = plain(input.body) || null
  if (body && body.length > REVIEW_LIMITS.reply) {
    throw new ReviewError(
      "INVALID_INPUT",
      `reply must be at most ${REVIEW_LIMITS.reply} characters`,
    )
  }
  const [row] = await db
    .select({ id: reviews.id, replyBody: reviews.replyBody, repliedAt: reviews.repliedAt })
    .from(reviews)
    .where(eq(reviews.publicId, input.reviewId))
    .limit(1)
  if (!row) throw new ReviewError("NOT_FOUND", "review not found")
  if (row.replyBody === body) return { id: input.reviewId, reply: replyOf(row), changed: false }

  const next = {
    replyBody: body,
    repliedAt: body ? input.now : null,
    replyAdminId: body && input.actor.type === "admin" ? (input.actor.id ?? null) : null,
  }
  // Guarded on the read reply, so a concurrent edit is not overwritten or audited twice.
  const guard = and(eq(reviews.id, row.id), sql`${reviews.replyBody} IS ${row.replyBody}`)
  const [updated] = await platform.atomic([
    db.update(reviews).set(next).where(guard).toSQL(),
    auditStatement(
      db,
      {
        actor: input.actor,
        action: "reviews:reply",
        entityType: "review",
        entityPublicId: input.reviewId,
        before: { reply: row.replyBody },
        after: { reply: body },
        requestId: input.requestId,
      },
      input.now,
      sql`EXISTS (SELECT 1 FROM ${reviews} WHERE ${reviews.id} = ${row.id}
        AND ${reviews.replyBody} IS ${body} AND ${reviews.repliedAt} IS ${next.repliedAt})`,
    ),
  ])
  if (!updated) throw new ReviewError("CONFLICT", "review changed, reload and retry")
  return { id: input.reviewId, reply: replyOf(next), changed: true }
}
