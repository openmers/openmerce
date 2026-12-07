import { adminRoleAssignments, rolePermissions, roles } from "@openmers/db"
import { asc, eq, inArray, sql } from "drizzle-orm"
import type { Db } from "../../../platform"
import type { RoleItem } from "./types"

// shortcut: roles are few, so the list is not paginated; add a cursor if stores reach hundreds of roles.
async function queryRoles(db: Db, publicId?: string): Promise<RoleItem[]> {
  const rows = await db
    .select({
      id: roles.id,
      publicId: roles.publicId,
      code: roles.code,
      name: roles.name,
      description: roles.description,
      isSystem: roles.isSystem,
      createdAt: roles.createdAt,
      updatedAt: roles.updatedAt,
    })
    .from(roles)
    .where(publicId === undefined ? undefined : eq(roles.publicId, publicId))
    .orderBy(asc(roles.id))
  if (rows.length === 0) return []
  const perms = await db
    .select({ roleId: rolePermissions.roleId, permission: rolePermissions.permission })
    .from(rolePermissions)
    .where(
      inArray(
        rolePermissions.roleId,
        rows.map((r) => r.id),
      ),
    )
    .orderBy(asc(rolePermissions.permission))
  const counts = await db
    .select({ roleId: adminRoleAssignments.roleId, n: sql<number>`count(*)` })
    .from(adminRoleAssignments)
    .groupBy(adminRoleAssignments.roleId)
  return rows.map(({ id, ...row }) => ({
    ...row,
    assignmentCount: Number(counts.find((c) => c.roleId === id)?.n ?? 0),
    permissions: perms.filter((p) => p.roleId === id).map((p) => p.permission),
  }))
}

/** Every role (channel-agnostic definitions) with its permissions and assignment count. */
export function listRoles(p: { db: Db }): Promise<RoleItem[]> {
  return queryRoles(p.db)
}

/** One role, or `null` when the public id is unknown. */
export async function getRole(p: { db: Db }, publicId: string): Promise<RoleItem | null> {
  return (await queryRoles(p.db, publicId))[0] ?? null
}
