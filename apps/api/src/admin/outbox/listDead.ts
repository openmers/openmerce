import { listDeadOutbox } from "@openmers/core"
import { ORPCError } from "@orpc/server"
import { base } from "../../orpc/base"

/** `admin.outbox.listDead`: dead rows, newest first; the cursor is the internal id, opaque to clients. */
export const listDeadRoute = base.admin.outbox.listDead.handler(async ({ input, context }) => {
  const cursor = input.cursor === undefined ? undefined : Number(input.cursor)
  if (cursor !== undefined && !Number.isSafeInteger(cursor)) {
    throw new ORPCError("INVALID_INPUT", { message: "invalid cursor" })
  }
  const page = await listDeadOutbox(context.ctx.platform, { cursor, limit: input.limit })
  return {
    items: page.items,
    nextCursor: page.nextCursor === null ? null : String(page.nextCursor),
  }
})
