import { createPage } from "@openmers/core"
import { base } from "../../orpc/base"

/** `admin.pages.create`: linked to the caller's channel and the default channel. */
export const createPageRoute = base.admin.pages.create.handler(async ({ input, context }) => {
  const created = await createPage(context.ctx, input)
  return { ok: true as const, ...created }
})
