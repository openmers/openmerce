import { auditStatement, createAdminInvite, resolveGrants } from "@openmers/core"
import { ORPCError } from "@orpc/server"
import { base } from "../../orpc/base"
import { accessCtx } from "../admins/ctx"

/**
 * `admin.invites.create` (`admins:write`): the core row is created without an audit write, so the
 * admin row + invite token + outbox mail stay in core and the audit row is added right after.
 * Optional `assignments` pass the same escalation rule as `admin.admins.assign` before anything is written.
 */
export const createInvite = base.admin.invites.create.handler(async ({ input, context }) => {
  const { platform } = context.ctx
  const assignments = await resolveGrants(accessCtx(context), input.assignments ?? [])
  const result = await createAdminInvite(
    platform,
    { email: input.email, name: input.name, requestId: context.ctx.requestId, assignments },
    context.ctx.now,
  )
  if (!result.ok) throw new ORPCError("CONFLICT", { message: "already an admin" })

  await platform.atomic([
    auditStatement(
      platform.db,
      {
        actor: { type: "admin", id: context.admin?.id },
        action: "admins:invite",
        entityType: "admin_user",
        entityPublicId: result.adminPublicId,
        channelId: context.ctx.channel.id,
        ...(input.assignments?.length ? { after: { assignments: input.assignments } } : {}),
        requestId: context.ctx.requestId,
      },
      context.ctx.now,
    ),
  ])
  return { ok: true as const, adminId: result.adminPublicId }
})
