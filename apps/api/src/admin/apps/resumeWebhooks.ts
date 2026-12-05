import { resumeWebhooks } from "@openmers/core"
import { ORPCError } from "@orpc/server"
import { base } from "../../orpc/base"

/** `admin.apps.resumeWebhooks`: clears suspension and the failure counter; 404 when none is suspended. */
export const resumeWebhooksRoute = base.admin.apps.resumeWebhooks.handler(
  async ({ input, context }) => {
    const adminUserId = context.admin?.id
    if (adminUserId === undefined) throw new ORPCError("UNAUTHENTICATED")
    const ok = await resumeWebhooks(
      context.ctx.platform,
      { publicId: input.id, adminUserId },
      context.ctx.now,
    )
    if (!ok) throw new ORPCError("NOT_FOUND", { message: "askıda webhook aboneliği yok" })
    return { ok: true as const }
  },
)
