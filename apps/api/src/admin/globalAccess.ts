import { getAdminAccess, RpcError } from "@openmers/contract"
import { canGrant } from "@openmers/core"
import type { ApiContext } from "../rpc/base"
import type { Procedure } from "./accessScope"

/**
 * Whether the procedure's permission is held on all channels (a `null`-channel assignment). The guard
 * only checks the request channel; installation-wide state (shared tax rates, global switches, the
 * outbox) must not be changed or read by an admin bound to some channels only.
 */
export function hasGlobalAccess(
  context: Pick<ApiContext, "admin" | "apiKey">,
  procedure: Procedure,
): boolean {
  const assignments = (context.admin ?? context.apiKey)?.assignments
  if (!assignments) throw new RpcError("UNAUTHENTICATED")
  const permission = getAdminAccess(procedure)
  return permission !== undefined && canGrant(assignments, [], null, permission)
}

/** `hasGlobalAccess` as a gate: `FORBIDDEN` unless the permission is held on all channels. */
export function assertGlobalAccess(
  context: Pick<ApiContext, "admin" | "apiKey">,
  procedure: Procedure,
): void {
  if (!hasGlobalAccess(context, procedure)) throw new RpcError("FORBIDDEN")
}
