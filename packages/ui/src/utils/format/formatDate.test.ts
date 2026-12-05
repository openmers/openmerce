import { describe, expect, it } from "vitest"
import { formatDate } from "./formatDate"

const timestamp = Date.UTC(2024, 0, 2, 15, 4)
const utcOptions: Intl.DateTimeFormatOptions = {
  timeZone: "UTC",
  dateStyle: "medium",
  timeStyle: "short",
}

describe("formatDate", () => {
  it("formats with the given locale and options", () => {
    expect(formatDate(timestamp, "en-US", utcOptions)).toBe("Jan 2, 2024, 3:04 PM")
    expect(formatDate(timestamp, "de-DE", utcOptions)).toBe("02.01.2024, 15:04")
  })

  it("defaults to a medium date and short time", () => {
    const formatted = formatDate(timestamp, "en-US")
    expect(formatted).toContain("2024")
    expect(formatted).toMatch(/\d{1,2}:\d{2}/)
  })

  it("defaults to en-US when no locale is given", () => {
    expect(formatDate(timestamp, undefined, utcOptions)).toBe(
      formatDate(timestamp, "en-US", utcOptions),
    )
  })
})
