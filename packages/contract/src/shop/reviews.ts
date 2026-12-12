import { z } from "zod"
import { cursorInputSchema, pageSchema } from "../shared/pagination"
import { procedure } from "../shared/procedure"

// Product reviews (09-built-in-apps/04-urun-yorumlari): approved reviews are public, writing needs a
// signed-in customer. A store that has not enabled the app answers 404 to everyone.

const productId = z.string().min(1).max(64)

/** The store's single reply to a review; null when there is none. */
export const reviewReplySchema = z.object({ body: z.string(), repliedAt: z.number().int() })

export const shopReviewSchema = z.object({
  id: z.string(),
  rating: z.number().int(),
  title: z.string().nullable(),
  body: z.string(),
  displayName: z.string(),
  verifiedPurchase: z.boolean(),
  locale: z.string(),
  createdAt: z.number().int(),
  /** The store's reply; present only on approved reviews, which are the only ones listed. */
  reply: reviewReplySchema.nullable(),
})

export const ratingSummarySchema = z.object({
  count: z.number().int(),
  average: z.number().nullable(),
  /** Approved review counts for ratings 1..5. */
  histogram: z.tuple([z.number(), z.number(), z.number(), z.number(), z.number()]),
})

export const productRatingSummarySchema = z.object({
  productId: z.string(),
  count: z.number().int(),
  average: z.number().nullable(),
})

export const shopReviews = {
  /** Approval aggregates for listing cards in one batch; empty when the app is disabled. */
  summaries: procedure
    .input(z.object({ productIds: z.array(productId).min(1).max(100) }))
    .output(z.object({ items: z.array(productRatingSummarySchema) })),
  /** Approved reviews of a live product, newest first, with the rating summary; anonymous allowed. */
  list: procedure
    .input(cursorInputSchema.extend({ productId }))
    .output(pageSchema(shopReviewSchema).extend({ summary: ratingSummarySchema })),
  /** One review per customer and product (409); it stays hidden until a moderator approves it. */
  create: procedure
    .input(
      z.object({
        productId,
        rating: z.number().int().min(1).max(5),
        title: z.string().max(150).nullish(),
        body: z.string().min(1).max(5000),
        displayName: z.string().max(50).nullish(),
      }),
    )
    .output(
      z.object({ id: z.string(), status: z.literal("pending"), verifiedPurchase: z.boolean() }),
    ),
}
