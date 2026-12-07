import { adminRoleAssignments } from "@openmers/db"
import { and, eq, type SQL, sql } from "drizzle-orm"
import { type AtomicStatement, affected } from "../../../platform"
import { auditStatement } from "../../audit"
import { bumpAdminSessionVersion } from "../session/bumpSessionVersion"
import { assertCanGrant, roleGrants } from "./escalation"
import {
  assertNotSelf,
  auditActor,
  loadAdmin,
  loadRole,
  mapAccessWriteError,
  resolveChannel,
} from "./statements"
import {
  type AdminAccessCtx,
  AdminAccessError,
  type AssignmentRef,
  type ResolvedGrant,
} from "./types"

/**
 * Resolves public ids and applies the escalation rule (`admins:write` + every permission of the role in
 * the target scope). Used by `assignRole` and by invites that carry assignments.
 */
export async function resolveGrants(
  ctx: AdminAccessCtx,
  refs: readonly AssignmentRef[],
): Promise<ResolvedGrant[]> {
  const out: ResolvedGrant[] = []
  for (const ref of refs) {
    const role = await loadRole(ctx.platform.db, ref.roleId)
    const channelId = await resolveChannel(ctx.platform.db, ref.channelId)
    assertCanGrant(ctx.actor.assignments, roleGrants(role), channelId, "admins:write")
    out.push({ roleId: role.id, channelId })
  }
  return out
}

export type AssignmentInput = AssignmentRef & { adminId: string }

async function prepare(ctx: AdminAccessCtx, input: AssignmentInput) {
  const admin = await loadAdmin(ctx.platform.db, input.adminId)
  assertNotSelf(ctx, admin.id)
  const [grant] = (await resolveGrants(ctx, [input])) as [ResolvedGrant]
  const match = and(
    eq(adminRoleAssignments.adminUserId, admin.id),
    eq(adminRoleAssignments.roleId, grant.roleId),
    sql`coalesce(${adminRoleAssignments.channelId}, 0) = ${grant.channelId ?? 0}`,
  ) as SQL
  const exists = sql`EXISTS (SELECT 1 FROM ${adminRoleAssignments} WHERE ${match})`
  const audit = (action: "assign" | "unassign", when: SQL) =>
    auditStatement(
      ctx.platform.db,
      {
        actor: auditActor(ctx),
        action: "admins:write",
        entityType: "admin_user",
        entityPublicId: input.adminId,
        channelId: grant.channelId ?? undefined,
        after: { [action]: { roleId: input.roleId, channelId: input.channelId } },
        requestId: ctx.requestId,
      },
      ctx.now,
      when,
    )
  return { admin, grant, match, exists, audit }
}

/** Assigns a role in a channel (`null` = every channel); assigning an existing pair writes nothing. */
export async function assignRole(ctx: AdminAccessCtx, input: AssignmentInput): Promise<void> {
  const p = ctx.platform
  const { admin, grant, exists, audit } = await prepare(ctx, input)
  const fresh = sql`NOT ${exists}`
  const stmts: AtomicStatement[] = [
    audit("assign", fresh),
    bumpAdminSessionVersion(p.db, { adminId: admin.id }, ctx.now, fresh),
    p.db
      .insert(adminRoleAssignments)
      .values({ adminUserId: admin.id, ...grant, createdAt: ctx.now })
      .onConflictDoNothing()
      .toSQL(),
  ]
  try {
    await p.atomic(stmts)
  } catch (error) {
    mapAccessWriteError(error)
  }
}

/**
 * Removes one assignment. Same escalation rule as assigning, so a weaker admin cannot strip a
 * stronger one; the last SuperAdmin assignment is refused by the database (`LAST_SUPERADMIN`).
 */
export async function unassignRole(ctx: AdminAccessCtx, input: AssignmentInput): Promise<void> {
  const p = ctx.platform
  const { admin, match, exists, audit } = await prepare(ctx, input)
  const stmts: AtomicStatement[] = [
    audit("unassign", exists),
    bumpAdminSessionVersion(p.db, { adminId: admin.id }, ctx.now, exists),
    p.db.delete(adminRoleAssignments).where(match).toSQL(),
  ]
  try {
    const result = await p.atomic(stmts)
    if (!affected(result, stmts.length - 1)) {
      throw new AdminAccessError("NOT_FOUND", "assignment not found")
    }
  } catch (error) {
    mapAccessWriteError(error)
  }
}
