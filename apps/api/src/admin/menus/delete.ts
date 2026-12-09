import { deleteMenu } from "@openmers/core"
import { base } from "../../orpc/base"

/** `admin.menus.delete`: removes the menu and its items from the current channel. */
export const deleteMenuRoute = base.admin.menus.delete.handler(async ({ input, context }) => {
  const result = await deleteMenu(context.ctx, input.handle)
  return { ok: true as const, ...result }
})
