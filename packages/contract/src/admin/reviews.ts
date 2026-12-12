import { z } from "zod"
import { adminProcedure } from "../shared/adminProcedure"
import { agentTool } from "../shared/agentTool"
import { cursorInputSchema, pageSchema } from "../shared/pagination"
import { reviewReplySchema } from "../shop/reviews"

// Product reviews built-in app (09-built-in-apps/04-urun-yorumlari): store-wide on/off flag (off by
// default) and the moderation queue. Reviews follow their product's channels; the author's customer id
// is never part of the output.

const id = z.string().min(1).max(64)

export const reviewsSettingsSchema = z.object({ enabled: z.boolean() })
export const reviewStatusSchema = z.enum(["pending", "approved", "flagged", "rejected"])

export const adminReviewSchema = z.object({
  id: z.string(),
  productId: z.string(),
  rating: z.number().int(),
  title: z.string().nullable(),
  body: z.string(),
  displayName: z.string(),
  status: reviewStatusSchema,
  verifiedPurchase: z.boolean(),
  locale: z.string(),
  source: z.enum(["storefront", "import", "invite"]),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
  reply: reviewReplySchema.nullable(),
})

export const adminReviewsSettingsGet = adminProcedure("settings:read")
  .meta(agentTool({ risk: "read", summary: "Read whether product reviews are enabled." }))
  .output(reviewsSettingsSchema)

export const adminReviewsSettingsUpdate = adminProcedure("settings:write")
  .meta(
    agentTool({ risk: "write", summary: "Turn product reviews on or off for the whole store." }),
  )
  .input(reviewsSettingsSchema)
  .output(reviewsSettingsSchema)

export const adminReviewsList = adminProcedure("reviews:moderate")
  .meta(
    agentTool({
      risk: "read",
      summary:
        "List product reviews of the channel, newest first; filter by status, rating, or text in the product name, title or body.",
    }),
  )
  .input(
    cursorInputSchema.extend({
      status: reviewStatusSchema.optional(),
      q: z.string().trim().max(100).optional(),
      rating: z.number().int().min(1).max(5).optional(),
    }),
  )
  .output(pageSchema(adminReviewSchema))

export const adminReviewsModerate = adminProcedure("reviews:moderate")
  .meta(
    agentTool({
      risk: "write",
      summary: "Set a review's status: approved makes it public, rejected or flagged hides it.",
    }),
  )
  .input(z.object({ id, status: reviewStatusSchema }))
  .output(z.object({ id: z.string(), status: reviewStatusSchema, changed: z.boolean() }))

export const adminReviewsModerateMany = adminProcedure("reviews:moderate")
  .meta(
    agentTool({
      risk: "write",
      summary:
        "Set one status on up to 100 reviews at once; already-matching and unknown reviews are skipped.",
    }),
  )
  .input(z.object({ ids: z.array(id).min(1).max(100), status: reviewStatusSchema }))
  .output(
    z.object({
      changed: z.number().int(),
      unchanged: z.number().int(),
      missing: z.number().int(),
      skipped: z.number().int(),
    }),
  )

export const adminReviewsReply = adminProcedure("reviews:moderate")
  .meta(
    agentTool({
      risk: "external",
      summary:
        "Set, edit or clear (empty body) the store's public reply to a review; shown once the review is approved.",
    }),
  )
  .input(z.object({ id, body: z.string().max(5000) }))
  .output(z.object({ id: z.string(), reply: reviewReplySchema.nullable(), changed: z.boolean() }))

export const adminReviews = {
  settings: { get: adminReviewsSettingsGet, update: adminReviewsSettingsUpdate },
  list: adminReviewsList,
  moderate: adminReviewsModerate,
  moderateMany: adminReviewsModerateMany,
  reply: adminReviewsReply,
}
