import type { Platform } from "../../platform"
import type { AuditActor } from "../audit"
import { moderateReview, type ReviewStatus } from "./moderation"
import { ReviewError } from "./reviews"

export const BULK_MODERATE_MAX_REVIEWS = 100

export type ModerateReviewsInput = {
  reviewIds: string[]
  status: ReviewStatus
  actor: AuditActor
  now: number
  requestId?: string
}

/**
 * `changed`: status really set (one audit row each, like a single moderation); `unchanged`: already
 * in the requested status; `missing`: unknown review; `skipped`: changed concurrently (`CONFLICT`).
 */
export type ModerateReviewsResult = {
  changed: number
  unchanged: number
  missing: number
  skipped: number
}

/** Sets one status on up to 100 reviews, one guarded moderation per review. */
export async function moderateReviews(
  platform: Pick<Platform, "db" | "atomic">,
  input: ModerateReviewsInput,
): Promise<ModerateReviewsResult> {
  const ids = [...new Set(input.reviewIds)]
  if (ids.length < 1 || ids.length > BULK_MODERATE_MAX_REVIEWS) {
    throw new ReviewError(
      "INVALID_INPUT",
      `reviewIds must hold 1..${BULK_MODERATE_MAX_REVIEWS} reviews`,
    )
  }
  const result = { changed: 0, unchanged: 0, missing: 0, skipped: 0 }
  for (const reviewId of ids) {
    try {
      const { changed } = await moderateReview(platform, { ...input, reviewId })
      if (changed) result.changed++
      else result.unchanged++
    } catch (error) {
      if (!(error instanceof ReviewError)) throw error
      if (error.code === "NOT_FOUND") result.missing++
      else if (error.code === "CONFLICT") result.skipped++
      else throw error
    }
  }
  return result
}
