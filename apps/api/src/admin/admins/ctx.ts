import { RpcError } from "@openmers/contract"
import type { AdminAccessCtx } from "@openmers/core"
import type { ApiContext } from "../../rpc/base"

/** Role/admin write context: the signed-in admin with every assignment (escalation checks). */
export function accessCtx(context: Pick<ApiContext, "admin" | "ctx">): AdminAccessCtx {
  if (!context.admin) throw new RpcError("UNAUTHENTICATED")
  const { ctx } = context
  return { platform: ctx.platform, actor: context.admin, now: ctx.now, requestId: ctx.requestId }
}
