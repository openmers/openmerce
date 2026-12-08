/**
 * Inverse of `channelDay`: the half-open `[start, end)` epoch-ms window of one calendar day in a
 * channel's IANA time zone. Only `Intl` is used. A day is measured from its local midnight to the
 * next local midnight, so a DST day is 23 or 25 hours, not always 24. An invalid or empty zone
 * falls back to UTC, matching `channelDay`.
 */
const CIVIL_PARTS = {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
} as const

type CivilParts = {
  year: number
  month: number
  day: number
  hour: number
  minute: number
  second: number
}

function formatter(timeZone: string): Intl.DateTimeFormat {
  const zone = timeZone.trim() === "" ? "UTC" : timeZone
  try {
    return new Intl.DateTimeFormat("en-CA", { ...CIVIL_PARTS, timeZone: zone })
  } catch {
    return new Intl.DateTimeFormat("en-CA", { ...CIVIL_PARTS, timeZone: "UTC" })
  }
}

function civilAt(fmt: Intl.DateTimeFormat, instant: number): CivilParts {
  // Midnight and second boundaries only need second precision.
  const parts = fmt.formatToParts(new Date(Math.floor(instant / 1000) * 1000))
  const value = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((part) => part.type === type)?.value ?? "0")
  return {
    year: value("year"),
    month: value("month"),
    day: value("day"),
    hour: value("hour"),
    minute: value("minute"),
    second: value("second"),
  }
}

/** How far the zone's wall clock is ahead of UTC at `instant`, in ms (positive east of UTC). */
function offsetMs(fmt: Intl.DateTimeFormat, instant: number): number {
  const base = Math.floor(instant / 1000) * 1000
  const p = civilAt(fmt, base)
  const wall = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second)
  return wall - base
}

/** Epoch ms of local midnight for `day`; a three-pass fixup settles zones that shift at midnight. */
function startOfLocalDay(day: string, timeZone: string): number {
  const [year, month, date] = parseDay(day)
  const utcMidnight = Date.UTC(year, month - 1, date)
  const fmt = formatter(timeZone)
  let start = utcMidnight
  for (let i = 0; i < 3; i++) {
    const next = utcMidnight - offsetMs(fmt, start)
    if (next === start) break
    start = next
  }
  return start
}

function parseDay(day: string): [number, number, number] {
  const [year = 0, month = 0, date = 0] = day.split("-").map(Number)
  return [year, month, date]
}

/** Calendar-day arithmetic on a `YYYY-MM-DD` string (UTC math, format preserved). */
export function addDays(day: string, amount: number): string {
  const [year, month, date] = parseDay(day)
  const shifted = new Date(Date.UTC(year, month - 1, date + amount))
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${shifted.getUTCFullYear()}-${pad(shifted.getUTCMonth() + 1)}-${pad(shifted.getUTCDate())}`
}

/** Half-open `[startMs, endMs)` of `day` in `timeZone`; `23:59:59.999` of the day is inside it. */
export function dayBounds(day: string, timeZone: string): [start: number, end: number] {
  return [startOfLocalDay(day, timeZone), startOfLocalDay(addDays(day, 1), timeZone)]
}
