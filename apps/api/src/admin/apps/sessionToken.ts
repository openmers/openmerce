import { appByPublicId, appSessionIssuer, signAppSessionJwt } from "@openmers/core"
import { ORPCError } from "@orpc/server"
import { base } from "../../orpc/base"

/** `admin.apps.sessionToken`: 60-second JWT for the app's iframe; `iss` is the public origin. */
export const sessionTokenRoute = base.admin.apps.sessionToken.handler(
  async ({ input, context }) => {
    const adminPublicId = context.admin?.publicId
    if (adminPublicId === undefined) throw new ORPCError("UNAUTHENTICATED")
    const app = await appByPublicId(context.ctx.platform, input.id)
    if (!app) throw new ORPCError("NOT_FOUND", { message: "uygulama kurulu değil" })
    const issuer = appSessionIssuer({
      publicUrl: context.publicUrl,
      channel: context.ctx.channel,
    })
    const { token, expiresAt } = await signAppSessionJwt(context.ctx.platform, {
      issuer,
      appPublicId: app.publicId,
      adminPublicId,
      now: context.ctx.now,
    })
    return { token, expiresAt }
  },
)
