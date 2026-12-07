import { adminRoleAssignments, adminUsers, channels, roles } from "@openmers/db"
import { asc, eq } from "drizzle-orm"
import type { Db } from "../../../platform"
import type { AdminItem } from "./types"

// shortcut: admin teams are small, so the list is not paginated; add a cursor if that changes.
async function queryAdmins(db: Db, publicId?: string): Promise<AdminItem[]> {
  const where = publicId === undefined ? undefined : eq(adminUsers.publicId, publicId)
  const admins = await db
    .select({
      id: adminUsers.id,
      publicId: adminUsers.publicId,
      name: adminUsers.name,
      email: adminUsers.email,
      status: adminUsers.status,
      createdAt: adminUsers.createdAt,
    })
    .from(adminUsers)
    .where(where)
    .orderBy(asc(adminUsers.id))
  if (admins.length === 0) return []
  const rows = await db
    .select({
      adminUserId: adminRoleAssignments.adminUserId,
      roleId: roles.publicId,
      roleCode: roles.code,
      channelId: channels.publicId,
    })
    .from(adminRoleAssignments)
    .innerJoin(adminUsers, eq(adminUsers.id, adminRoleAssignments.adminUserId))
    .innerJoin(roles, eq(roles.id, adminRoleAssignments.roleId))
    .leftJoin(channels, eq(channels.id, adminRoleAssignments.channelId))
    .where(where)
    .orderBy(asc(adminRoleAssignments.id))
  return admins.map(({ id, createdAt, ...admin }) => ({
    ...admin,
    createdAt: createdAt.getTime(),
    assignments: rows.filter((r) => r.adminUserId === id).map(({ adminUserId: _, ...a }) => a),
  }))
}

/** Every admin (invited, active, suspended) with their role assignments. */
export function listAdmins(p: { db: Db }): Promise<AdminItem[]> {
  return queryAdmins(p.db)
}

/** One admin, or `null` when the public id is unknown. */
export async function getAdmin(p: { db: Db }, publicId: string): Promise<AdminItem | null> {
  return (await queryAdmins(p.db, publicId))[0] ?? null
}
