import { installPrivateApp } from "@openmers/core"
import { ORPCError } from "@orpc/server"
import { base } from "../../orpc/base"
import { appView } from "./view"

/** `admin.apps.installPrivate`: the plain token crosses the wire once and is never stored. */
export const installPrivateAppRoute = base.admin.apps.installPrivate.handler(
  async ({ input, context }) => {
    const adminUserId = context.admin?.id
    if (adminUserId === undefined) throw new ORPCError("UNAUTHENTICATED")
    const { app, token } = await installPrivateApp(
      context.ctx.platform,
      { name: input.name, permissions: input.permissions, installedByAdminId: adminUserId },
      context.ctx.now,
    )
    return { app: appView(app), token }
  },
)
