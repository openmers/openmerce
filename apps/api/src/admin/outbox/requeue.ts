import { requeueDead } from "@openmers/core"
import { ORPCError } from "@orpc/server"
import { base } from "../../orpc/base"

/** `admin.outbox.requeue`: one dead row back to pending; 404 when it is not dead (or already handled). */
export const requeueRoute = base.admin.outbox.requeue.handler(async ({ input, context }) => {
  const ok = await requeueDead(context.ctx.platform, input.id, context.ctx.now)
  if (!ok) throw new ORPCError("NOT_FOUND", { message: "dead outbox satırı yok" })
  return { ok: true as const }
})
