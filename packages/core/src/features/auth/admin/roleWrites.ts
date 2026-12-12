import {
  accessPolicies,
  adminRoleAssignments,
  PUBLIC_ID_PREFIXES,
  rolePermissions,
  roles,
} from "@openmers/db"
import { and, eq, sql } from "drizzle-orm"
import { type AtomicStatement, affected } from "../../../platform"
import { auditStatement } from "../../audit"
import { newPublicId } from "../../ids"
import { SUPER_ADMIN_ROLE } from "../permissions/registry"
import { assertCanGrant } from "./escalation"
import {
  assertEditable,
  auditActor,
  loadRole,
  mapAccessWriteError,
  validPermissions,
} from "./statements"
import { type AdminAccessCtx, AdminAccessError } from "./types"

export type CreateRoleInput = {
  code: string
  name: string
  description?: string | null
  permissions?: readonly string[]
}

export type RolePatch = { name?: string; description?: string | null }

function nonEmpty(value: string, label: string): string {
  const trimmed = value.trim()
  if (trimmed.length === 0) throw new AdminAccessError("INVALID_INPUT", `${label} cannot be empty`)
  return trimmed
}

/**
 * A new role with its permissions. An unassigned role grants nothing yet, so no escalation check here:
 * assigning it later checks every permission of the role against the actor.
 */
export async function createRole(
  ctx: AdminAccessCtx,
  input: CreateRoleInput,
): Promise<{ publicId: string }> {
  const p = ctx.platform
  const code = nonEmpty(input.code, "code")
  if (code === SUPER_ADMIN_ROLE) throw new AdminAccessError("CONFLICT", "role code is reserved")
  const name = nonEmpty(input.name, "name")
  const permissions = validPermissions(input.permissions ?? [])
  const publicId = newPublicId(PUBLIC_ID_PREFIXES.roles)
  const roleId = sql`(SELECT ${roles.id} FROM ${roles} WHERE ${roles.publicId} = ${publicId})`
  const stmts: AtomicStatement[] = [
    p.db
      .insert(roles)
      .values({
        publicId,
        code,
        name,
        description: input.description?.trim() || null,
        isSystem: false,
        createdAt: ctx.now,
        updatedAt: ctx.now,
      })
      .toSQL(),
    ...permissions.map((permission) =>
      p.db.insert(rolePermissions).values({ roleId, permission, createdAt: ctx.now }).toSQL(),
    ),
    auditStatement(
      p.db,
      {
        actor: auditActor(ctx),
        action: "roles:write",
        entityType: "role",
        entityPublicId: publicId,
        after: { code, name, permissions },
        requestId: ctx.requestId,
      },
      ctx.now,
    ),
  ]
  try {
    await p.atomic(stmts)
  } catch (error) {
    mapAccessWriteError(error)
  }
  return { publicId }
}

/** Renames or re-describes a role; the `code` is an identifier and never changes. */
export async function updateRole(
  ctx: AdminAccessCtx,
  input: { publicId: string; patch: RolePatch },
): Promise<{ publicId: string }> {
  const p = ctx.platform
  const role = await loadRole(p.db, input.publicId)
  assertEditable(role)
  const patch: Partial<typeof roles.$inferInsert> = {}
  if (input.patch.name !== undefined) patch.name = nonEmpty(input.patch.name, "name")
  if (input.patch.description !== undefined) {
    patch.description = input.patch.description?.trim() || null
  }
  // A role's name is what other admins see when it is assigned; same scope rule as its permissions.
  const scopes = await p.db
    .selectDistinct({ channelId: adminRoleAssignments.channelId })
    .from(adminRoleAssignments)
    .where(eq(adminRoleAssignments.roleId, role.id))
  for (const scope of scopes) {
    assertCanGrant(ctx.actor.assignments, [], scope.channelId, "roles:write")
  }
  const stmts: AtomicStatement[] = [
    auditStatement(
      p.db,
      {
        actor: auditActor(ctx),
        action: "roles:write",
        entityType: "role",
        entityPublicId: input.publicId,
        after: patch,
        requestId: ctx.requestId,
      },
      ctx.now,
      sql`EXISTS (SELECT 1 FROM ${roles} WHERE ${roles.id} = ${role.id})`,
    ),
    p.db
      .update(roles)
      .set({ ...patch, updatedAt: ctx.now })
      .where(and(eq(roles.id, role.id), eq(roles.isSystem, false)))
      .toSQL(),
  ]
  try {
    const result = await p.atomic(stmts)
    if (!affected(result, stmts.length - 1))
      throw new AdminAccessError("NOT_FOUND", "role not found")
  } catch (error) {
    mapAccessWriteError(error)
  }
  return { publicId: input.publicId }
}

/**
 * Deletes an unassigned, non-system role with its permissions and its record-level policies (they
 * scope nobody once the role is gone). Refused with `CONFLICT` while any admin holds the role.
 */
export async function deleteRole(
  ctx: AdminAccessCtx,
  input: { publicId: string },
): Promise<{ publicId: string }> {
  const p = ctx.platform
  const role = await loadRole(p.db, input.publicId)
  assertEditable(role)
  const unassigned = sql`NOT EXISTS (SELECT 1 FROM ${adminRoleAssignments}
    WHERE ${adminRoleAssignments.roleId} = ${role.id})`
  const [assigned] = await p.db
    .select({ id: adminRoleAssignments.id })
    .from(adminRoleAssignments)
    .where(eq(adminRoleAssignments.roleId, role.id))
    .limit(1)
  if (assigned) throw new AdminAccessError("CONFLICT", "role is assigned: unassign it first")

  const guard = sql`${unassigned} AND EXISTS (SELECT 1 FROM ${roles}
    WHERE ${roles.id} = ${role.id} AND ${roles.isSystem} = 0)`
  const stmts: AtomicStatement[] = [
    auditStatement(
      p.db,
      {
        actor: auditActor(ctx),
        action: "roles:write",
        entityType: "role",
        entityPublicId: input.publicId,
        after: { publicId: input.publicId, deleted: true },
        requestId: ctx.requestId,
      },
      ctx.now,
      guard,
    ),
    p.db
      .delete(accessPolicies)
      .where(and(eq(accessPolicies.roleId, role.id), guard))
      .toSQL(),
    p.db
      .delete(rolePermissions)
      .where(and(eq(rolePermissions.roleId, role.id), guard))
      .toSQL(),
    p.db
      .delete(roles)
      .where(and(eq(roles.id, role.id), guard))
      .toSQL(),
  ]
  try {
    const result = await p.atomic(stmts)
    if (!affected(result, stmts.length - 1)) {
      throw new AdminAccessError("CONFLICT", "role changed concurrently")
    }
  } catch (error) {
    mapAccessWriteError(error)
  }
  return { publicId: input.publicId }
}
