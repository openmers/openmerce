import { describe, expect, it } from "vitest"
import { RULE_MAX_CONDITIONS, validateRule } from "./ruleSchema"

function errorsOf(input: unknown): string[] {
  const result = validateRule(input)
  expect(result.ok).toBe(false)
  return result.ok ? [] : result.errors
}

describe("validateRule", () => {
  it("accepts and normalizes the documented examples", () => {
    const result = validateRule({
      all: [
        { field: "total_paid", currency: "usd", op: ">=", value: 1000 },
        { field: "orders_count", op: ">=", value: 5 },
      ],
    })
    expect(result).toEqual({
      ok: true,
      rule: {
        all: [
          { field: "total_paid", currency: "USD", op: ">=", value: 1000 },
          { field: "orders_count", op: ">=", value: 5 },
        ],
      },
    })
  })

  it("accepts a nested any inside all", () => {
    const result = validateRule({
      all: [
        { field: "orders_count", op: ">=", value: 1 },
        { any: [{ field: "tag", op: "in", value: ["VIP"] }] },
      ],
    })
    expect(result.ok).toBe(true)
    if (result.ok) {
      const nested = result.rule.all?.[1]
      expect(nested).toEqual({ any: [{ field: "tag", op: "in", value: ["vip"] }] })
    }
  })

  it("rejects more than 12 conditions", () => {
    const all = Array.from({ length: RULE_MAX_CONDITIONS + 1 }, () => ({
      field: "orders_count",
      op: ">=",
      value: 1,
    }))
    expect(errorsOf({ all }).join("\n")).toMatch(/at most 12 conditions/)
  })

  it("rejects three levels of nesting", () => {
    const errors = errorsOf({
      all: [{ any: [{ all: [{ field: "orders_count", op: ">=", value: 1 }] }] }],
    })
    expect(errors.join("\n")).toMatch(/nesting deeper than 2 levels/)
  })

  it("rejects an unknown field", () => {
    const errors = errorsOf({ all: [{ field: "lifetime_value", op: ">=", value: 1 }] })
    expect(errors.join("\n")).toMatch(/unknown field "lifetime_value"/)
  })

  it("rejects an unknown operator", () => {
    const errors = errorsOf({ all: [{ field: "orders_count", op: ">", value: 1 }] })
    expect(errors.join("\n")).toMatch(/rule\.all\[0\]\.op/)
  })

  it("rejects extra keys", () => {
    const errors = errorsOf({
      all: [{ field: "has_account", value: true, op: ">=" }],
    })
    expect(errors.join("\n")).toMatch(/unrecognized key/i)
  })

  it("rejects an empty rule and empty lists", () => {
    expect(errorsOf({}).join("\n")).toMatch(/needs "all" or "any"/)
    expect(errorsOf({ all: [] }).join("\n")).toMatch(/non-empty array/)
  })

  it("rejects unknown group keys at the top level", () => {
    expect(errorsOf({ all: [], not: [] }).join("\n")).toMatch(/unexpected key\(s\): not/)
  })

  it("rejects invalid source, consent, currency and country values", () => {
    expect(
      errorsOf({ all: [{ field: "source", op: "in", value: ["unknown"] }] }).join("\n"),
    ).toMatch(/rule\.all\[0\]\.value\.0/)
    expect(
      errorsOf({
        all: [{ field: "consent", channel: "fax", purpose: "marketing", value: "granted" }],
      }).join("\n"),
    ).toMatch(/rule\.all\[0\]\.channel/)
    expect(
      errorsOf({ all: [{ field: "total_paid", currency: "US", op: ">=", value: 1 }] }).join("\n"),
    ).toMatch(/three-letter currency/)
    expect(errorsOf({ all: [{ field: "country", op: "in", value: ["DEU"] }] }).join("\n")).toMatch(
      /two-letter country/,
    )
  })

  it("rejects a non-integer or negative condition value", () => {
    expect(errorsOf({ all: [{ field: "orders_count", op: ">=", value: 1.5 }] }).join("\n")).toMatch(
      /rule\.all\[0\]\.value/,
    )
    expect(errorsOf({ all: [{ field: "orders_count", op: ">=", value: -1 }] }).join("\n")).toMatch(
      /rule\.all\[0\]\.value/,
    )
  })
})
