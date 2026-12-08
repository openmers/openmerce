import type { LegalPolicy } from "../../../../config/legal-policy"

export const DAY_MS = 86_400_000

/** Per-line facts the window needs; the caller loads them from the order/snapshot. */
export type WithdrawalLineFacts = {
  orderLineId: number
  quantity: number
  /** Variant or product `withdrawal_exempt_kind` is non-empty. */
  withdrawalExempt: boolean
  /** `order_lines.customizes_goods`. */
  customized: boolean
  /** Digital line whose entitlement was already downloaded. */
  digitalEntitlementUsed: boolean
}

export type WithdrawalWindow = {
  /** Whether the withdrawal right is still available (no delivery yet means never closed). */
  open: boolean
  /** Last instant the right is open; `null` when no delivery is known. */
  closesAt: number | null
  /** Lines the customer may select for a withdrawal. */
  selectableLines: WithdrawalLineFacts[]
}

/**
 * Pure withdrawal window (10-kargo §3): starts at `delivered_at`, no delivery means it never closes.
 * A line is selectable unless it is exempt by product/variant flag or by a policy exception
 * (customized goods, a digital right that already started downloading).
 */
export function computeWindow(input: {
  policy: LegalPolicy
  deliveredAt: number | null
  now: number
  lines: readonly WithdrawalLineFacts[]
}): WithdrawalWindow {
  const { policy, deliveredAt, now, lines } = input
  const closesAt = deliveredAt === null ? null : deliveredAt + policy.withdrawalWindowDays * DAY_MS
  const open = closesAt === null || now <= closesAt
  const selectableLines = lines.filter(
    (line) =>
      !line.withdrawalExempt &&
      !(policy.customizedGoodsExempt && line.customized) &&
      !(policy.digitalAfterStartExempt && line.digitalEntitlementUsed),
  )
  return { open, closesAt, selectableLines }
}
