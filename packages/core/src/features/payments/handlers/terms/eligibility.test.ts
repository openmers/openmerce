import { expect, it } from "vitest"
import { termsEligibility } from "./eligibility"

it("checks approval, terms and overdue in order", () => {
  expect(termsEligibility({ approved: true, termDays: 30, overdueCount: 0 })).toEqual({ ok: true })
  expect(termsEligibility({ approved: false, termDays: 30, overdueCount: 0 })).toEqual({
    ok: false,
    reason: "NOT_APPROVED",
  })
  expect(termsEligibility({ approved: true, termDays: null, overdueCount: 0 })).toEqual({
    ok: false,
    reason: "NO_TERMS",
  })
  expect(termsEligibility({ approved: true, termDays: 30, overdueCount: 1 })).toEqual({
    ok: false,
    reason: "OVERDUE",
  })
})
