import { contract } from "@openmers/contract"
import { listAudit, resolvePermissions } from "@openmers/core"
import { ORPCError } from "@orpc/server"
import { Hono } from "hono"
import { fromContract } from "../../rpc/adminRoute"
import type { RpcEnv } from "../../rpc/context"

const list = fromContract(contract.admin.audit.list)

/**
 * Admin audit (`/rpc/admin/audit/list`): `seq` descending, scoped to the active channel. Rows without
 * a channel are global events and only surface for admins holding `audit:read` globally.
 */
export const auditRoutes = new Hono<RpcEnv>().post("/list", list.guard, list.input, async (c) => {
  const input = c.req.valid("json")
  const cursor = input.cursor === undefined ? undefined : Number(input.cursor)
  if (cursor !== undefined && !Number.isSafeInteger(cursor)) {
    throw new ORPCError("INVALID_INPUT", { message: "invalid cursor" })
  }
  const admin = c.var.rpc.admin
  const global =
    admin !== undefined &&
    resolvePermissions(
      admin.assignments.filter((assignment) => assignment.channelId === null),
      0,
    ).has("audit:read")

  const page = await listAudit(c.var.rpc.ctx.platform.db, {
    cursor,
    limit: input.limit,
    action: input.action,
    entityType: input.entityType,
    channelId: c.var.rpc.ctx.channel.id,
    includeNullChannel: global,
  })
  return c.json(
    {
      items: page.items.map((row) => ({
        id: row.publicId,
        createdAt: row.createdAt,
        actor: { type: row.actorType, id: row.actorId, name: row.actorName },
        action: row.action,
        entityType: row.entityType,
        entityPublicId: row.entityPublicId,
        channelId: row.channelId,
      })),
      nextCursor: page.nextCursor === null ? null : String(page.nextCursor),
    },
    200,
  )
})
