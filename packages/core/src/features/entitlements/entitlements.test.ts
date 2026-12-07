import { describe, expect, it } from "vitest"
import type { Platform } from "../../platform"
import type { BooleanEntitlement, LimitEntitlement } from "../../platform/ports/entitlements"
import { EntitlementError, requireEnabled, requireWithin } from "./guard"
import { selfHostEntitlements } from "./selfHost"

const BOOLEAN_KEYS: readonly BooleanEntitlement[] = ["hub.enabled", "organization.enabled"]
const LIMIT_KEYS: readonly LimitEntitlement[] = [
  "hub.bindings.max",
  "organization.stores.max",
  "orders.monthly",
]

/** Minimal platform: only the port the guards read. */
function platform(rights: {
  enabled?: boolean
  limit?: number | null
}): Pick<Platform, "entitlements"> {
  return {
    entitlements: {
      async enabled(): Promise<boolean> {
        return rights.enabled ?? false
      },
      async limit(): Promise<number | null> {
        return rights.limit ?? null
      },
    },
  }
}

describe("selfHostEntitlements", () => {
  it("leaves hub and organization features off", async () => {
    for (const key of BOOLEAN_KEYS) {
      expect(await selfHostEntitlements.enabled(key)).toBe(false)
    }
  })

  it("reports every limit as unlimited", async () => {
    for (const key of LIMIT_KEYS) {
      expect(await selfHostEntitlements.limit(key)).toBeNull()
    }
  })
})

describe("requireEnabled", () => {
  it("throws ENTITLEMENT_DISABLED when the feature is off", async () => {
    for (const key of BOOLEAN_KEYS) {
      const error = await requireEnabled(platform({ enabled: false }), key).catch((e) => e)
      expect(error).toBeInstanceOf(EntitlementError)
      expect(error.code).toBe("ENTITLEMENT_DISABLED")
      expect(error.message).toContain(key)
    }
  })

  it("passes when the feature is on", async () => {
    for (const key of BOOLEAN_KEYS) {
      await expect(requireEnabled(platform({ enabled: true }), key)).resolves.toBeUndefined()
    }
  })
})

describe("requireWithin", () => {
  it("allows the item that reaches the limit but not the one after it", async () => {
    const p = platform({ limit: 2 })
    await expect(requireWithin(p, "hub.bindings.max", 1)).resolves.toBeUndefined()
    const error = await requireWithin(p, "hub.bindings.max", 2).catch((e) => e)
    expect(error).toBeInstanceOf(EntitlementError)
    expect(error.code).toBe("ENTITLEMENT_EXCEEDED")
    expect(error.message).toContain("hub.bindings.max")
  })

  it("never throws when the limit is unlimited", async () => {
    for (const key of LIMIT_KEYS) {
      await expect(
        requireWithin(platform({ limit: null }), key, 1_000_000),
      ).resolves.toBeUndefined()
    }
  })

  it("always throws when the limit is zero", async () => {
    for (const key of LIMIT_KEYS) {
      await expect(requireWithin(platform({ limit: 0 }), key, 0)).rejects.toBeInstanceOf(
        EntitlementError,
      )
    }
  })
})

describe("EntitlementError", () => {
  it("declares 402 for both codes", () => {
    expect(new EntitlementError("ENTITLEMENT_DISABLED", "off").status).toBe(402)
    expect(new EntitlementError("ENTITLEMENT_EXCEEDED", "over").status).toBe(402)
  })
})
