import { setMenu } from "@openmers/core"
import { base } from "../../orpc/base"

/** `admin.menus.set`: creates or replaces the whole tree in the current channel. */
export const setMenuRoute = base.admin.menus.set.handler(async ({ input, context }) => {
  const result = await setMenu(context.ctx, input)
  return { ok: true as const, ...result }
})
