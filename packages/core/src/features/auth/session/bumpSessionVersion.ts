import { adminRoleAssignments, adminUsers } from "@openmers/db"
import { and, eq, type SQL, sql } from "drizzle-orm"
import type { AtomicStatement, Db } from "../../../platform"

/** One admin, or every admin assigned to a role. */
export type SessionBumpTarget = { adminId: number } | { roleId: number }

/**
 * An `atomic()` statement that bumps `admin_users.session_version` of the affected admins: their open
 * sessions are rejected on the next request (`loadAdminActor`), so a role, permission or status change
 * takes effect at once. With `when` the bump runs only if the guard holds (same batch as the change).
 */
export function bumpAdminSessionVersion(
  db: Db,
  target: SessionBumpTarget,
  now: number,
  when?: SQL,
): AtomicStatement {
  const who =
    "adminId" in target
      ? eq(adminUsers.id, target.adminId)
      : sql`${adminUsers.id} IN (SELECT ${adminRoleAssignments.adminUserId} FROM ${adminRoleAssignments}
          WHERE ${adminRoleAssignments.roleId} = ${target.roleId})`
  return db
    .update(adminUsers)
    .set({ sessionVersion: sql`${adminUsers.sessionVersion} + 1`, updatedAt: new Date(now) })
    .where(when ? and(who, when) : who)
    .toSQL()
}
