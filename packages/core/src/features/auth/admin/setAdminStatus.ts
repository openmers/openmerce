import { adminInvites, adminUsers } from "@openmers/db"
import { and, eq, isNull, sql } from "drizzle-orm"
import { type AtomicStatement, affected } from "../../../platform"
import { auditStatement } from "../../audit"
import { bumpAdminSessionVersion } from "../session/bumpSessionVersion"
import { assertCanGrant, roleGrants } from "./escalation"
import {
  assertNotSelf,
  assignmentsOf,
  auditActor,
  loadAdmin,
  mapAccessWriteError,
} from "./statements"
import { type AdminAccessCtx, AdminAccessError } from "./types"

/**
 * Suspends or reactivates an admin (never an `invited` one, never yourself). The actor must be able to
 * grant every assignment the target holds, so a weaker admin cannot lock out a stronger one. The
 * target's `session_version` is bumped in the same batch: a suspended admin's sessions end at once.
 * Suspending also retires the target's open one-time tokens (any outstanding password reset link) in
 * that same batch, so reactivation never revives a token issued before the suspension.
 */
export async function setAdminStatus(
  ctx: AdminAccessCtx,
  input: { adminId: string; status: "active" | "suspended" },
): Promise<{ adminId: string; status: "active" | "suspended" }> {
  const p = ctx.platform
  const admin = await loadAdmin(p.db, input.adminId)
  assertNotSelf(ctx, admin.id)
  if (admin.status === "invited") {
    throw new AdminAccessError(
      "CONFLICT",
      "an invited admin becomes active by accepting the invite",
    )
  }
  if (admin.status === input.status) return { adminId: input.adminId, status: input.status }
  for (const a of await assignmentsOf(p.db, admin.id)) {
    assertCanGrant(
      ctx.actor.assignments,
      roleGrants({ code: a.roleCode, permissions: a.permissions }),
      a.channelId,
      "admins:write",
    )
  }

  const unchanged = sql`EXISTS (SELECT 1 FROM ${adminUsers}
    WHERE ${adminUsers.id} = ${admin.id} AND ${adminUsers.status} = ${admin.status})`
  const stmts: AtomicStatement[] = [
    auditStatement(
      p.db,
      {
        actor: auditActor(ctx),
        action: "admins:write",
        entityType: "admin_user",
        entityPublicId: input.adminId,
        before: { status: admin.status },
        after: { status: input.status },
        requestId: ctx.requestId,
      },
      ctx.now,
      unchanged,
    ),
    bumpAdminSessionVersion(p.db, { adminId: admin.id }, ctx.now, unchanged),
  ]
  if (input.status === "suspended") {
    stmts.push(
      p.db
        .update(adminInvites)
        .set({ acceptedAt: ctx.now })
        .where(and(eq(adminInvites.adminUserId, admin.id), isNull(adminInvites.acceptedAt)))
        .toSQL(),
    )
  }
  stmts.push(
    p.db
      .update(adminUsers)
      .set({ status: input.status, updatedAt: new Date(ctx.now) })
      .where(and(eq(adminUsers.id, admin.id), eq(adminUsers.status, admin.status)))
      .toSQL(),
  )
  try {
    const result = await p.atomic(stmts)
    if (!affected(result, stmts.length - 1)) {
      throw new AdminAccessError("CONFLICT", "admin status changed concurrently")
    }
  } catch (error) {
    mapAccessWriteError(error)
  }
  return { adminId: input.adminId, status: input.status }
}
