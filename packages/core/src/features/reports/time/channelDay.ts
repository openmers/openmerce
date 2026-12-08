/**
 * Pure day bucketing for report rows. The "day" of a report row is the calendar day in the
 * channel's IANA time zone, so a shop whose channel is `Europe/Istanbul` books 23:30 UTC on the
 * next day. Only `Intl` is used; no time zone database is added. An invalid or empty zone falls
 * back to UTC so a bad channel setting cannot drop an event.
 */
const DAY_PARTS = { year: "numeric", month: "2-digit", day: "2-digit" } as const

export function channelDay(eventTime: number, timeZone: string): string {
  const parts = formatter(timeZone).formatToParts(new Date(eventTime))
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? ""
  return `${get("year")}-${get("month")}-${get("day")}`
}

function formatter(timeZone: string): Intl.DateTimeFormat {
  const zone = timeZone.trim() === "" ? "UTC" : timeZone
  try {
    return new Intl.DateTimeFormat("en-CA", { ...DAY_PARTS, timeZone: zone })
  } catch {
    return new Intl.DateTimeFormat("en-CA", { ...DAY_PARTS, timeZone: "UTC" })
  }
}
