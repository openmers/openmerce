// Feature and quota rights. Cloud control plane implements it; self-host uses the permissive default.
export type BooleanEntitlement = "hub.enabled" | "organization.enabled"
export type LimitEntitlement = "hub.bindings.max" | "organization.stores.max" | "orders.monthly"
export type EntitlementKey = BooleanEntitlement | LimitEntitlement
/** `null` = unlimited. */
export type Entitlements = {
  enabled(key: BooleanEntitlement): Promise<boolean>
  limit(key: LimitEntitlement): Promise<number | null>
}
