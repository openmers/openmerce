import { listOutbox } from "@openmers/core"
import { ORPCError } from "@orpc/server"
import { base } from "../../orpc/base"

/** `admin.outbox.list`: pending/failed/dead rows, newest first; the cursor is the internal id, opaque to clients. */
export const listRoute = base.admin.outbox.list.handler(async ({ input, context }) => {
  const cursor = input.cursor === undefined ? undefined : Number(input.cursor)
  if (cursor !== undefined && !Number.isSafeInteger(cursor)) {
    throw new ORPCError("INVALID_INPUT", { message: "invalid cursor" })
  }
  const page = await listOutbox(context.ctx.platform, {
    cursor,
    limit: input.limit,
    status: input.status,
  })
  return {
    items: page.items,
    nextCursor: page.nextCursor === null ? null : String(page.nextCursor),
  }
})
