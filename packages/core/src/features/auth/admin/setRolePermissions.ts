import { adminRoleAssignments, rolePermissions, roles } from "@openmers/db"
import { eq, sql } from "drizzle-orm"
import { type AtomicStatement, affected } from "../../../platform"
import { auditStatement } from "../../audit"
import { bumpAdminSessionVersion } from "../session/bumpSessionVersion"
import { assertCanGrant } from "./escalation"
import {
  assertEditable,
  auditActor,
  loadRole,
  mapAccessWriteError,
  validPermissions,
} from "./statements"
import { type AdminAccessCtx, AdminAccessError } from "./types"

/**
 * Replaces a role's permission set. Every added or removed permission must be held by the actor in
 * every scope the role is assigned in (`canGrant`, via `roles:write`). All admins holding the role get
 * their `session_version` bumped in the same batch, so the new set applies on their next request.
 */
export async function setRolePermissions(
  ctx: AdminAccessCtx,
  input: { publicId: string; permissions: readonly string[] },
): Promise<{ publicId: string; permissions: string[] }> {
  const p = ctx.platform
  const role = await loadRole(p.db, input.publicId)
  assertEditable(role)
  const next = validPermissions(input.permissions)
  const before = new Set(role.permissions)
  const after = new Set(next)
  const changed = [
    ...next.filter((perm) => !before.has(perm)),
    ...role.permissions.filter((perm) => !after.has(perm)),
  ]
  if (changed.length === 0) return { publicId: input.publicId, permissions: next }

  const scopes = await p.db
    .selectDistinct({ channelId: adminRoleAssignments.channelId })
    .from(adminRoleAssignments)
    .where(eq(adminRoleAssignments.roleId, role.id))
  for (const scope of scopes) {
    assertCanGrant(ctx.actor.assignments, changed, scope.channelId, "roles:write")
  }

  const guard = sql`EXISTS (SELECT 1 FROM ${roles} WHERE ${roles.id} = ${role.id})`
  const stmts: AtomicStatement[] = [
    auditStatement(
      p.db,
      {
        actor: auditActor(ctx),
        action: "roles:write",
        entityType: "role",
        entityPublicId: input.publicId,
        before: { permissions: role.permissions },
        after: { permissions: next },
        requestId: ctx.requestId,
      },
      ctx.now,
      guard,
    ),
    bumpAdminSessionVersion(p.db, { roleId: role.id }, ctx.now, guard),
    p.db.delete(rolePermissions).where(eq(rolePermissions.roleId, role.id)).toSQL(),
    ...next.map((permission) =>
      p.db
        .insert(rolePermissions)
        .values({ roleId: role.id, permission, createdAt: ctx.now })
        .toSQL(),
    ),
    p.db.update(roles).set({ updatedAt: ctx.now }).where(eq(roles.id, role.id)).toSQL(),
  ]
  try {
    const result = await p.atomic(stmts)
    if (!affected(result, stmts.length - 1))
      throw new AdminAccessError("NOT_FOUND", "role not found")
  } catch (error) {
    mapAccessWriteError(error)
  }
  return { publicId: input.publicId, permissions: next }
}
