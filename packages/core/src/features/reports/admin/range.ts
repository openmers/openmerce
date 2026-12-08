import { addDays } from "../time/dayBounds"
import { ReportAdminError } from "./types"

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/
/** Inclusive day count cap for one overview request (05-ticaret/16-raporlama.md section 4). */
export const MAX_REPORT_DAYS = 366

export type ValidRange = {
  from: string
  to: string
  /** Inclusive day count of the requested period. */
  days: number
  previousFrom: string
  previousTo: string
}

function isRealDay(day: string): boolean {
  // `addDays` normalizes an impossible date (2026-02-31 → 2026-03-03), so a round trip proves it.
  return DAY_RE.test(day) && addDays(day, 0) === day
}

/**
 * Validates a `YYYY-MM-DD` range and derives the immediately preceding equal-length period.
 * An invalid day, reversed order or a period longer than `MAX_REPORT_DAYS` is a 400.
 */
export function validateRange(input: { from: string; to: string }): ValidRange {
  if (!isRealDay(input.from)) throw new ReportAdminError("invalid from day")
  if (!isRealDay(input.to)) throw new ReportAdminError("invalid to day")
  if (input.from > input.to) throw new ReportAdminError("from must not be after to")

  const days = dayDistance(input.from, input.to) + 1
  if (days > MAX_REPORT_DAYS) {
    throw new ReportAdminError(`range must not exceed ${MAX_REPORT_DAYS} days`)
  }

  const previousTo = addDays(input.from, -1)
  const previousFrom = addDays(previousTo, -(days - 1))
  return { from: input.from, to: input.to, days, previousFrom, previousTo }
}

/** Whole days between two valid `YYYY-MM-DD` values (Europe-independent UTC calendar math). */
function dayDistance(from: string, to: string): number {
  const parse = (day: string) => {
    const [year = 0, month = 0, date = 0] = day.split("-").map(Number)
    return Date.UTC(year, month - 1, date)
  }
  return Math.round((parse(to) - parse(from)) / 86_400_000)
}

/** Every day of an inclusive range, in order. */
export function listDays(from: string, days: number): string[] {
  return Array.from({ length: days }, (_, index) => addDays(from, index))
}
