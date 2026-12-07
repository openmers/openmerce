import { adminRoleAssignments, adminUsers, channels, rolePermissions, roles } from "@openmers/db"
import { eq } from "drizzle-orm"
import type { Db } from "../../../platform"
import type { AuditActor } from "../../audit"
import { isPermission } from "../permissions/registry"
import type { RoleAssignment } from "../permissions/resolvePermissions"
import { type AdminAccessCtx, AdminAccessError } from "./types"

export type LoadedRole = { id: number; code: string; isSystem: boolean; permissions: string[] }

export async function loadRole(db: Db, publicId: string): Promise<LoadedRole> {
  const [role] = await db
    .select({ id: roles.id, code: roles.code, isSystem: roles.isSystem })
    .from(roles)
    .where(eq(roles.publicId, publicId))
    .limit(1)
  if (!role) throw new AdminAccessError("NOT_FOUND", "role not found")
  const rows = await db
    .select({ permission: rolePermissions.permission })
    .from(rolePermissions)
    .where(eq(rolePermissions.roleId, role.id))
  return { ...role, permissions: rows.map((r) => r.permission) }
}

/** System roles (`SuperAdmin`) keep their definition; only assignments change. */
export function assertEditable(role: LoadedRole): void {
  if (role.isSystem) throw new AdminAccessError("SYSTEM_ROLE", "system roles cannot be changed")
}

export async function loadAdmin(db: Db, publicId: string) {
  const [admin] = await db
    .select({ id: adminUsers.id, status: adminUsers.status })
    .from(adminUsers)
    .where(eq(adminUsers.publicId, publicId))
    .limit(1)
  if (!admin) throw new AdminAccessError("NOT_FOUND", "admin not found")
  return admin
}

export function assertNotSelf(ctx: AdminAccessCtx, adminId: number): void {
  if (adminId === ctx.actor.id) {
    throw new AdminAccessError("FORBIDDEN", "you cannot change your own roles or status")
  }
}

/** Channel `public_id` → internal id; `null` stays `null` (every channel). */
export async function resolveChannel(db: Db, publicId: string | null): Promise<number | null> {
  if (publicId === null) return null
  const [row] = await db
    .select({ id: channels.id })
    .from(channels)
    .where(eq(channels.publicId, publicId))
    .limit(1)
  if (!row) throw new AdminAccessError("INVALID_INPUT", `unknown channel: ${publicId}`)
  return row.id
}

/** Dedupes and checks every code against the permission registry. */
export function validPermissions(list: readonly string[]): string[] {
  const unique = [...new Set(list)]
  const unknown = unique.filter((p) => !isPermission(p))
  if (unknown.length > 0) {
    throw new AdminAccessError("INVALID_INPUT", `unknown permission: ${unknown.join(", ")}`)
  }
  return unique.sort()
}

/** An admin's assignments with each role's permissions (escalation checks against a target). */
export async function assignmentsOf(db: Db, adminId: number): Promise<RoleAssignment[]> {
  const rows = await db
    .select({
      id: adminRoleAssignments.id,
      roleId: roles.id,
      roleCode: roles.code,
      channelId: adminRoleAssignments.channelId,
    })
    .from(adminRoleAssignments)
    .innerJoin(roles, eq(roles.id, adminRoleAssignments.roleId))
    .where(eq(adminRoleAssignments.adminUserId, adminId))
  const out: RoleAssignment[] = []
  for (const r of rows) {
    const perms = await db
      .select({ permission: rolePermissions.permission })
      .from(rolePermissions)
      .where(eq(rolePermissions.roleId, r.roleId))
    out.push({
      roleCode: r.roleCode,
      channelId: r.channelId,
      permissions: perms.map((p) => p.permission),
    })
  }
  return out
}

export function auditActor(ctx: AdminAccessCtx): AuditActor {
  return { type: "admin", id: ctx.actor.id }
}

/** Maps the migration 0026 trigger aborts and unique violations to typed errors; others rethrow. */
export function mapAccessWriteError(error: unknown): never {
  const message = error instanceof Error ? error.message : String(error)
  if (message.includes("SUPERADMIN_PROTECTED")) {
    throw new AdminAccessError("SUPERADMIN_PROTECTED", "the SuperAdmin role is protected")
  }
  if (message.includes("LAST_SUPERADMIN")) {
    throw new AdminAccessError(
      "LAST_SUPERADMIN",
      "the last SuperAdmin assignment cannot be removed",
    )
  }
  if (/UNIQUE/i.test(message) && /roles\.code/i.test(message)) {
    throw new AdminAccessError("CONFLICT", "role code is already used")
  }
  throw error
}
