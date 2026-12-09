import { describe, expect, it } from "vitest"
import { formatLogLine } from "./format"
import { redactPersonal } from "./redact"

const NOW = 1_700_000_000_000 // 2023-11-14T22:13:20.000Z

function parse(line: string): Record<string, unknown> {
  return JSON.parse(line) as Record<string, unknown>
}

describe("redactPersonal", () => {
  it("masks e-mail, phone and token-like runs", () => {
    expect(redactPersonal("write to ali@example.com now")).toBe("write to a***@example.com now")
    expect(redactPersonal("call +90 (555) 123 45 67")).toBe("call [redacted]")
    expect(redactPersonal("auth Bearer abc123def456")).toBe("auth [redacted]")
    expect(redactPersonal("key sk_live_ABC123")).toBe("key [redacted]")
    expect(redactPersonal("hash a1b2c3d4e5f6a7b8c9d0e1f2 done")).toBe("hash [redacted] done")
  })

  it("keeps short ids, order numbers and dates", () => {
    expect(redactPersonal("order ord_ABC123 confirmed")).toBe("order ord_ABC123 confirmed")
    expect(redactPersonal("id abc123")).toBe("id abc123")
    expect(redactPersonal("date 2024-01-01")).toBe("date 2024-01-01")
    expect(redactPersonal("supercalifragilisticexpialidocious")).toBe(
      "supercalifragilisticexpialidocious",
    )
  })
})

describe("formatLogLine", () => {
  it("redacts secret-named keys and string field values", () => {
    const line = parse(
      formatLogLine({
        level: "error",
        message: "checkout failed for ali@example.com",
        fields: {
          password: "hunter2",
          accessToken: "abc",
          authorization: "Bearer xyz",
          note: "mail ali@example.com",
        },
        now: NOW,
      }),
    )
    expect(line.msg).toBe("checkout failed for a***@example.com")
    expect(line.password).toBe("[redacted]")
    expect(line.accessToken).toBe("[redacted]")
    expect(line.authorization).toBe("[redacted]")
    expect(line.note).toBe("mail a***@example.com")
  })

  it("formats the error with a redacted message and a stack cut to 8 lines", () => {
    const error = new Error("failed for ali@example.com")
    error.stack = Array.from({ length: 12 }, (_, i) => `line ${i} ali@example.com`).join("\n")
    const line = parse(formatLogLine({ level: "error", message: "boom", error, now: NOW }))
    const err = line.err as { name: string; message: string; stack: string }
    expect(err.name).toBe("Error")
    expect(err.message).toBe("failed for a***@example.com")
    expect(err.stack.split("\n")).toHaveLength(8)
    expect(err.stack).toContain("a***@example.com")
  })

  it("survives circular and non-JSON values", () => {
    const cycle: Record<string, unknown> = { name: "root" }
    cycle.self = cycle
    const line = parse(
      formatLogLine({
        level: "info",
        message: "state",
        fields: { cycle, big: 10n },
        now: NOW,
      }),
    )
    expect((line.cycle as { self: string }).self).toBe("[circular]")
    expect(line.big).toBe("10")
  })

  it("falls back to a valid line when a field getter throws", () => {
    const fields = {
      get boom(): string {
        throw new Error("nope")
      },
    }
    const line = parse(formatLogLine({ level: "error", message: "x", fields, now: NOW }))
    expect((line.err as { name: string }).name).toBe("SerializationError")
    expect(line.ts).toBe("2023-11-14T22:13:20.000Z")
  })

  it("is deterministic given now", () => {
    const input = { level: "info" as const, message: "same", now: NOW }
    expect(formatLogLine(input)).toBe(formatLogLine(input))
    expect(parse(formatLogLine(input)).ts).toBe("2023-11-14T22:13:20.000Z")
  })
})
