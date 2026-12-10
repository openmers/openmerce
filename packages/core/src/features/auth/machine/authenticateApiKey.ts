import { adminUsers, apiKeys } from "@openmers/db"
import { and, eq, gt, isNull, or } from "drizzle-orm"
import { assignmentsOf } from "../admin/statements"
import type { AdminAccessCtx } from "../admin/types"
import { SUPER_ADMIN_ROLE } from "../permissions/registry"
import type { RoleAssignment } from "../permissions/resolvePermissions"
import { isMachineKey, sha256Hex, verifyKey } from "./machineKey"

/** `last_used_at` is rewritten at most this often, so authenticating does not write on every request. */
export const API_KEY_LAST_USED_INTERVAL_MS = 5 * 60_000

/** An authenticated machine key: what the admin guard needs to scope the request. */
export type ApiKeyPrincipal = {
  id: number
  publicId: string
  createdByAdminId: number
  /** The key's effective grants: its own permissions intersected with the issuer's current ones. */
  assignments: RoleAssignment[]
}

/**
 * Per-channel intersection of a key's permissions with its issuer's assignments: in every channel the
 * key acts with only what it carries and the issuer still holds there, so demoting the issuer shrinks
 * the key. Pairs whose channels cannot overlap are dropped.
 */
export function keyAssignments(
  permissions: readonly string[],
  channelIds: readonly number[] | null,
  issuer: readonly RoleAssignment[],
): RoleAssignment[] {
  const out: RoleAssignment[] = []
  for (const keyChannel of channelIds ?? [null]) {
    for (const a of issuer) {
      if (keyChannel !== null && a.channelId !== null && keyChannel !== a.channelId) continue
      out.push({
        roleCode: "apiKey",
        channelId: keyChannel ?? a.channelId,
        permissions:
          a.roleCode === SUPER_ADMIN_ROLE
            ? [...permissions]
            : permissions.filter((perm) => a.permissions.includes(perm)),
      })
    }
  }
  return out
}

/**
 * The active key matching a presented bearer value, found by its digest; the plain value is never
 * stored or logged. `null` for a malformed, unknown, revoked or expired key, or one whose issuing
 * admin is no longer active (a suspended admin's keys stop with them).
 */
export async function authenticateApiKey(
  p: Pick<AdminAccessCtx["platform"], "db">,
  presented: string,
  now: number,
): Promise<ApiKeyPrincipal | null> {
  if (!isMachineKey(presented)) return null
  const [row] = await p.db
    .select({
      id: apiKeys.id,
      publicId: apiKeys.publicId,
      keyHash: apiKeys.keyHash,
      createdByAdminId: apiKeys.createdByAdminId,
      permissions: apiKeys.permissions,
      channelIds: apiKeys.channelIds,
      lastUsedAt: apiKeys.lastUsedAt,
    })
    .from(apiKeys)
    .innerJoin(adminUsers, eq(adminUsers.id, apiKeys.createdByAdminId))
    .where(
      and(
        eq(apiKeys.keyHash, await sha256Hex(presented)),
        isNull(apiKeys.revokedAt),
        or(isNull(apiKeys.expiresAt), gt(apiKeys.expiresAt, now)),
        eq(adminUsers.status, "active"),
      ),
    )
    .limit(1)
  if (!row || !(await verifyKey(presented, row.keyHash))) return null
  if (row.lastUsedAt === null || now - row.lastUsedAt >= API_KEY_LAST_USED_INTERVAL_MS) {
    await p.db.update(apiKeys).set({ lastUsedAt: now }).where(eq(apiKeys.id, row.id))
  }
  return {
    id: row.id,
    publicId: row.publicId,
    createdByAdminId: row.createdByAdminId,
    assignments: keyAssignments(
      row.permissions,
      row.channelIds,
      await assignmentsOf(p.db, row.createdByAdminId),
    ),
  }
}
