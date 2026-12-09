// Pure reporting math for the dashboard: channel-local "today", presets, deltas and rates.
// Money values stay in integer minor units; percentages are plain numbers.

export type RangePreset = "today" | "yesterday" | "last7" | "last30" | "custom"
export type DayRange = { from: string; to: string }

const DAY_MS = 86_400_000

/** Shift a `YYYY-MM-DD` day by whole days using UTC calendar math. */
export function shiftDay(day: string, delta: number): string {
  const [year = 0, month = 0, date = 0] = day.split("-").map(Number)
  return new Date(Date.UTC(year, month - 1, date) + delta * DAY_MS).toISOString().slice(0, 10)
}

/** The calendar day at `now` in the channel timezone; falls back to UTC for an unknown zone. */
export function dayInTimeZone(now: number, timeZone: string): string {
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(new Date(now))
    const pick = (type: Intl.DateTimeFormatPartTypes) =>
      parts.find((part) => part.type === type)?.value ?? ""
    const year = pick("year")
    const month = pick("month")
    const day = pick("day")
    if (!year || !month || !day) return new Date(now).toISOString().slice(0, 10)
    return `${year}-${month}-${day}`
  } catch {
    return new Date(now).toISOString().slice(0, 10)
  }
}

/** Resolve a preset to an inclusive day range; a reversed custom range is swapped. */
export function rangeForPreset(preset: RangePreset, today: string, custom: DayRange): DayRange {
  switch (preset) {
    case "today":
      return { from: today, to: today }
    case "yesterday": {
      const day = shiftDay(today, -1)
      return { from: day, to: day }
    }
    case "last30":
      return { from: shiftDay(today, -29), to: today }
    case "custom":
      return custom.from > custom.to
        ? { from: custom.to, to: custom.from }
        : { from: custom.from, to: custom.to }
    default:
      return { from: shiftDay(today, -6), to: today }
  }
}

/** Percent change from `previous` to `current`; null when the previous value is zero. */
export function percentChange(current: number, previous: number): number | null {
  if (previous === 0) return null
  return ((current - previous) / previous) * 100
}

/** Average basket in minor units; null with no orders. */
export function averageOrderValue(gross: number, orderCount: number): number | null {
  if (orderCount === 0) return null
  return Math.round(gross / orderCount)
}

/** Refunded amount as a percentage of gross revenue; zero gross reports 0. */
export function refundRate(refundedAmount: number, gross: number): number {
  return gross === 0 ? 0 : (refundedAmount / gross) * 100
}

/** One-decimal signed label such as `+12.3%`; null when there is nothing to compare. */
export function changeLabel(value: number | null): string | null {
  if (value === null) return null
  const rounded = Math.round(value * 10) / 10
  const sign = rounded > 0 ? "+" : ""
  return `${sign}${rounded.toFixed(1)}%`
}
