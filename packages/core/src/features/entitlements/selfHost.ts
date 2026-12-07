import type { Entitlements } from "../../platform/ports/entitlements"

/**
 * Self-host default: hub and organization features are off, and every limit is unlimited.
 * A paid host replaces this port with its own implementation.
 */
export const selfHostEntitlements: Entitlements = {
  async enabled(): Promise<boolean> {
    return false
  },
  async limit(): Promise<number | null> {
    return null
  },
}
