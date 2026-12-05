import { uninstallApp } from "@openmers/core"
import { ORPCError } from "@orpc/server"
import { base } from "../../orpc/base"

/** `admin.apps.uninstall`: token dies with the status change; 404 for an unknown/already removed app. */
export const uninstallAppRoute = base.admin.apps.uninstall.handler(async ({ input, context }) => {
  const adminUserId = context.admin?.id
  if (adminUserId === undefined) throw new ORPCError("UNAUTHENTICATED")
  const ok = await uninstallApp(
    context.ctx.platform,
    { publicId: input.id, adminUserId },
    context.ctx.now,
  )
  if (!ok) throw new ORPCError("NOT_FOUND", { message: "uygulama kurulu değil" })
  return { ok: true as const }
})
