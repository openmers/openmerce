import { createRedirect } from "@openmers/core"
import { base } from "../../orpc/base"

/** `admin.redirects.create`: a manual redirect on the caller's channel; chains are collapsed. */
export const createRedirectRoute = base.admin.redirects.create.handler(
  async ({ input, context }) => {
    const created = await createRedirect(context.ctx, input)
    return { ok: true as const, ...created }
  },
)
