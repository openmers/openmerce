import { listAudit, resolvePermissions } from "@openmers/core"
import { ORPCError } from "@orpc/server"
import { base } from "../../orpc/base"

/**
 * `admin.audit.list`: `seq` descending, scoped to the active channel. Rows without a channel are
 * global (system) events and only surface for admins holding `audit:read` globally.
 */
export const listAuditRoute = base.admin.audit.list.handler(async ({ input, context }) => {
  const cursor = input.cursor === undefined ? undefined : Number(input.cursor)
  if (cursor !== undefined && !Number.isSafeInteger(cursor)) {
    throw new ORPCError("INVALID_INPUT", { message: "invalid cursor" })
  }
  const global =
    context.admin !== undefined &&
    resolvePermissions(
      context.admin.assignments.filter((assignment) => assignment.channelId === null),
      0,
    ).has("audit:read")

  const page = await listAudit(context.ctx.platform.db, {
    cursor,
    limit: input.limit,
    action: input.action,
    entityType: input.entityType,
    channelId: context.ctx.channel.id,
    includeNullChannel: global,
  })
  return {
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
  }
})
