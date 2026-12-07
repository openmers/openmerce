import { DomainError, registerDomainStatus } from "../../errors"
import type { Platform } from "../../platform"
import type { BooleanEntitlement, LimitEntitlement } from "../../platform/ports/entitlements"

export type EntitlementErrorCode = "ENTITLEMENT_EXCEEDED" | "ENTITLEMENT_DISABLED"

const ENTITLEMENT_STATUS = {
  ENTITLEMENT_EXCEEDED: 402,
  ENTITLEMENT_DISABLED: 402,
} as const satisfies Record<EntitlementErrorCode, number>
registerDomainStatus(ENTITLEMENT_STATUS)

/** A refused feature or quota; the message always names the entitlement key. */
export class EntitlementError extends DomainError<EntitlementErrorCode> {
  constructor(
    readonly code: EntitlementErrorCode,
    message: string,
  ) {
    super(message, ENTITLEMENT_STATUS[code])
  }
}

/** Throws `ENTITLEMENT_DISABLED` when the feature is off. */
export async function requireEnabled(
  p: Pick<Platform, "entitlements">,
  key: BooleanEntitlement,
): Promise<void> {
  if (await p.entitlements.enabled(key)) return
  throw new EntitlementError("ENTITLEMENT_DISABLED", `entitlement disabled: ${key}`)
}

/**
 * Throws `ENTITLEMENT_EXCEEDED` when adding one more item (`current + 1`) would pass the limit;
 * `null` means unlimited.
 */
export async function requireWithin(
  p: Pick<Platform, "entitlements">,
  key: LimitEntitlement,
  current: number,
): Promise<void> {
  const limit = await p.entitlements.limit(key)
  if (limit === null || current < limit) return
  throw new EntitlementError(
    "ENTITLEMENT_EXCEEDED",
    `entitlement exceeded: ${key} (limit ${limit}, current ${current})`,
  )
}
