import { expect, vi } from "vitest"

const CONSOLE_METHODS = ["log", "info", "warn", "error", "debug"] as const
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/
const PHONE = /\+\d{10,}/

export type CapturedLogs = {
  /** Lines captured so far, oldest first (a copy). */
  lines: () => string[]
  /** Puts the original console methods back; safe to call more than once. */
  restore: () => void
  /** Fails the test when a captured line contains an email address or a long phone number. */
  expectNoPersonalData: () => void
}

function toText(value: unknown): string {
  if (typeof value === "string") return value
  if (value instanceof Error) return value.stack ?? `${value.name}: ${value.message}`
  try {
    return JSON.stringify(value) ?? String(value)
  } catch {
    return String(value)
  }
}

/** Captures console output for the duration of a test so it can be scanned for personal data. */
export function captureLogs(): CapturedLogs {
  const lines: string[] = []
  const spies = CONSOLE_METHODS.map((method) =>
    vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
      lines.push(args.map(toText).join(" "))
    }),
  )

  let restored = false
  const restore = () => {
    if (restored) return
    restored = true
    for (const spy of spies) spy.mockRestore()
  }

  return {
    lines: () => [...lines],
    restore,
    expectNoPersonalData: () => {
      const offenders = lines.filter((line) => EMAIL.test(line) || PHONE.test(line))
      expect(
        offenders,
        `captured console output contains personal data in ${offenders.length} line(s)`,
      ).toEqual([])
    },
  }
}
