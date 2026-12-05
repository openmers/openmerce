import { describe, expect, it } from "vitest"
import { z } from "zod"
import { STORE_DEFAULTS } from "./defaults"
import { mergeConfig } from "./mergeConfig"
import type { StoreConfig } from "./types"

describe("mergeConfig", () => {
  it("an empty store config keeps every default", () => {
    expect(mergeConfig(STORE_DEFAULTS)).toEqual(STORE_DEFAULTS)
  })

  it("arrays are replaced, never appended", () => {
    const merged = mergeConfig(STORE_DEFAULTS, {
      builtInApps: ["loyalty"],
      images: { widths: [200, 400] },
    })
    expect(merged.builtInApps).toEqual(["loyalty"])
    expect(merged.images.widths).toEqual([200, 400])
  })

  it("nested objects merge one level: a given key replaces the whole nested value", () => {
    const defaults: StoreConfig = {
      ...STORE_DEFAULTS,
      strategies: { orderNumber: { width: 6 }, taxLine: { rate: 20 } },
      customFields: { product: { warrantyMonths: z.number() } },
    }
    const merged = mergeConfig(defaults, {
      strategies: { orderNumber: { width: 4 }, stockLocation: { nearest: true } },
      customFields: { product: { dealerCode: z.string() } },
    })
    expect(merged.strategies).toEqual({
      orderNumber: { width: 4 },
      taxLine: { rate: 20 },
      stockLocation: { nearest: true },
    })
    expect(Object.keys(merged.customFields.product ?? {})).toEqual(["dealerCode"])
  })

  it("does not mutate the defaults", () => {
    const before = structuredClone(STORE_DEFAULTS)
    mergeConfig(STORE_DEFAULTS, { images: { widths: [1] } })
    expect(STORE_DEFAULTS).toEqual(before)
  })
})
