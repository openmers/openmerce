import { describe, expect, it } from "vitest"
import { z } from "zod"
import { STORE_DEFAULTS } from "./defaults"
import { mergeConfig } from "./mergeConfig"
import { StoreConfigError, validateConfig } from "./validateConfig"

const valid = mergeConfig(STORE_DEFAULTS, {})
const badPath = (config: unknown): string =>
  (() => {
    try {
      validateConfig(config)
      return "no error"
    } catch (error) {
      return error instanceof StoreConfigError ? error.path : "wrong error"
    }
  })()

describe("validateConfig", () => {
  it("accepts the merged defaults and a normal store config", () => {
    expect(validateConfig(valid)).toEqual(valid)
    const store = mergeConfig(STORE_DEFAULTS, {
      builtInApps: [{ id: "loyalty" }],
      strategies: { orderNumber: () => "2026-000001" },
      customFields: { product: { warrantyMonths: z.number().int() } },
      images: { widths: [320, 640] },
    })
    expect(validateConfig(store)).toEqual(store)
  })

  it("names the bad path for an out-of-range image width", () => {
    const config = { ...valid, images: { widths: [320, 0] } }
    expect(() => validateConfig(config)).toThrow(/images\.widths\.1/)
  })

  it("requires ascending image widths", () => {
    const config = { ...valid, images: { widths: [640, 320] } }
    expect(() => validateConfig(config)).toThrow(/"images\.widths"/)
  })

  it("rejects an unknown top-level key (a typo must not pass silently)", () => {
    const config = { ...valid, builtinApps: [] }
    expect(badPath(config)).toBe("builtinApps")
  })

  it("rejects a custom field that is not a Zod schema", () => {
    const config = {
      ...valid,
      customFields: { product: { warrantyMonths: 12 } },
    }
    expect(() => validateConfig(config)).toThrow(/customFields\.product\.warrantyMonths/)
  })

  it("rejects a non-object strategies map", () => {
    const config = { ...valid, strategies: [] }
    expect(badPath(config)).toBe("strategies")
  })
})
