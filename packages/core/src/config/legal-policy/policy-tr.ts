import type { LegalPolicy } from "./schema"

/**
 * Turkish distance-sales policy (10-kargo §3, data). This is the only place the withdrawal
 * numbers live; everything else reads the resolved policy.
 */
export const policyTr: LegalPolicy = {
  code: "policy-tr",
  withdrawalWindowDays: 14,
  windowStartsAt: "delivered_at",
  digitalAfterStartExempt: true,
  customizedGoodsExempt: true,
}
