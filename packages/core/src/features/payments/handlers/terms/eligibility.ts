export type TermsAccount = {
  approved: boolean
  /** Net days, e.g. 30; null when no terms are defined. */
  termDays: number | null
  overdueCount: number
}

export type TermsEligibility =
  | { ok: true }
  | { ok: false; reason: "NOT_APPROVED" | "NO_TERMS" | "OVERDUE" }

/** Pay-by-invoice needs an approved account, defined terms and no overdue invoice. */
export function termsEligibility(account: TermsAccount): TermsEligibility {
  if (!account.approved) return { ok: false, reason: "NOT_APPROVED" }
  if (!account.termDays || account.termDays <= 0) return { ok: false, reason: "NO_TERMS" }
  if (account.overdueCount > 0) return { ok: false, reason: "OVERDUE" }
  return { ok: true }
}
