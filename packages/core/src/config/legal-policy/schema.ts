import { z } from "zod"

/**
 * `legal_policy` setting (10-kargo §3). The withdrawal window and its exceptions are data, not
 * code: the store picks a policy; the default is `policy-tr`.
 */
export const legalPolicySchema = z.object({
  code: z.string().trim().min(1).max(40),
  /** Days from delivery; only `policy-tr` carries the number. */
  withdrawalWindowDays: z.number().int().min(1).max(365),
  /** The window is counted from `fulfillments.delivered_at`. */
  windowStartsAt: z.literal("delivered_at"),
  /** A digital right whose download already started is outside the withdrawal right. */
  digitalAfterStartExempt: z.boolean(),
  /** Goods personalized for the customer are outside the withdrawal right. */
  customizedGoodsExempt: z.boolean(),
})

export type LegalPolicy = z.infer<typeof legalPolicySchema>
