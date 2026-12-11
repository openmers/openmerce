import { type reviewStatuses, reviews } from "@openmers/db"
import { and, eq, sql } from "drizzle-orm"
import type { Platform } from "../../platform"
import { type AuditActor, auditStatement } from "../audit"
import { assertReviewsEnabled, ReviewError } from "./reviews"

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
