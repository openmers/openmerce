import { contract, RpcError } from "@openmers/contract"
import { auditStatement, createAdminInvite, resolveGrants } from "@openmers/core"
import { Hono } from "hono"
import { fromContract } from "../../rpc/adminRoute"
import type { RpcEnv } from "../../rpc/context"
import { accessCtx } from "../admins/ctx"

const create = fromContract(contract.admin.invites.create)

/** Admin SPA accept page; only the configured origin is used, never a request header. */
function inviteUrl(publicUrl: string): string {
  return `${publicUrl.replace(/\/+$/, "")}/admin/invite`
}

/**
 * Admin invites (`/rpc/admin/invites/*`): the core row is created without an audit write, so the admin
 * row, invite token and outbox mail stay in core and the audit row is added right after. Optional
 * `assignments` pass the same escalation rule as `admin.admins.assign` before anything is written.
 */
export const invitesRoutes = new Hono<RpcEnv>().post(
  "/create",
  create.guard,
  create.input,
  async (c) => {
    const input = c.req.valid("json")
    const { platform } = c.var.rpc.ctx
    const assignments = await resolveGrants(accessCtx(c.var.rpc), input.assignments ?? [])
    const result = await createAdminInvite(
      platform,
      {
        email: input.email,
        name: input.name,
        requestId: c.var.rpc.ctx.requestId,
        assignments,
        ...(c.var.rpc.publicUrl ? { inviteUrl: inviteUrl(c.var.rpc.publicUrl) } : {}),
      },
      c.var.rpc.ctx.now,
    )
    if (!result.ok) throw new RpcError("CONFLICT", { message: "already an admin" })

    await platform.atomic([
      auditStatement(
        platform.db,
        {
          actor: { type: "admin", id: c.var.rpc.admin?.id },
          action: "admins:invite",
          entityType: "admin_user",
          entityPublicId: result.adminPublicId,
          channelId: c.var.rpc.ctx.channel.id,
          ...(input.assignments?.length ? { after: { assignments: input.assignments } } : {}),
          requestId: c.var.rpc.ctx.requestId,
        },
        c.var.rpc.ctx.now,
      ),
    ])
    return c.json({ ok: true as const, adminId: result.adminPublicId }, 200)
  },
)
