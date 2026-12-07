import { allPermissions, isPermission, SUPER_ADMIN_ROLE } from "../permissions/registry"
import { type RoleAssignment, resolvePermissions } from "../permissions/resolvePermissions"
import { AdminAccessError } from "./types"

/**
 * Pure: what the actor holds in `channelId`. `null` asks "everywhere": only assignments with a `null`
 * channel count, so a channel-bound role never grants anything in that scope.
 */
export function heldIn(
  assignments: readonly RoleAssignment[],
  channelId: number | null,
): Set<string> {
  if (channelId !== null) return resolvePermissions(assignments, channelId)
  return resolvePermissions(
    assignments.filter((a) => a.channelId === null),
    0,
  )
}

/** What assigning a role grants: `SuperAdmin` is every registered permission; unknown codes grant nothing. */
export function roleGrants(role: { code: string; permissions: readonly string[] }): string[] {
  if (role.code === SUPER_ADMIN_ROLE) return [...allPermissions()]
  return role.permissions.filter((p) => isPermission(p))
}

/**
 * Escalation rule: the actor may grant (or take away) `permissions` in `channelId` only if they hold
 * every one of them there, plus `via` (`admins:write` / `roles:write`) in that same scope. A `null`
 * scope needs them through `null`-channel assignments; a SuperAdmin held everywhere passes all.
 */
export function canGrant(
  assignments: readonly RoleAssignment[],
  permissions: Iterable<string>,
  channelId: number | null,
  via: string,
): boolean {
  const held = heldIn(assignments, channelId)
  if (!held.has(via)) return false
  for (const p of permissions) if (!held.has(p)) return false
  return true
}

export function assertCanGrant(...args: Parameters<typeof canGrant>): void {
  if (!canGrant(...args)) {
    throw new AdminAccessError("FORBIDDEN", "you can only grant permissions you hold in that scope")
  }
}
