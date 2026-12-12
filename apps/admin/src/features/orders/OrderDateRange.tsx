import { DatePicker } from "@openmers/ui"
import type { ComponentProps } from "react"

export type Day = NonNullable<ComponentProps<typeof DatePicker>["value"]>
export type DayRange = { from?: Day; to?: Day }

/** Local midnight of the day, `offset` days later; the list filter takes epoch ms. */
function dayStart(day: Day, offset = 0): number {
  return new Date(day.year, day.month - 1, day.day + offset).getTime()
}

/** `from` inclusive at the first day's start, `to` exclusive at the day after the last day. */
export function rangeInput(range: DayRange): { from?: number; to?: number } {
  return {
    from: range.from ? dayStart(range.from) : undefined,
    to: range.to ? dayStart(range.to, 1) : undefined,
  }
}

/** Placed-at day range for the orders list; the parent owns the values and paging reset. */
export function OrderDateRange({
  value,
  onChange,
}: {
  value: DayRange
  onChange: (range: DayRange) => void
}) {
  return (
    <>
      <DatePicker
        aria-label="Placed from"
        value={value.from}
        maxValue={value.to}
        onValueChange={(from) => onChange({ ...value, from })}
        size="small"
        className="w-40"
      />
      <DatePicker
        aria-label="Placed to"
        value={value.to}
        minValue={value.from}
        onValueChange={(to) => onChange({ ...value, to })}
        size="small"
        className="w-40"
      />
    </>
  )
}
