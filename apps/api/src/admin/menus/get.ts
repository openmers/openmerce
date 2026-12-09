import { getMenu } from "@openmers/core"
import { ORPCError } from "@orpc/server"
import { base } from "../../orpc/base"

/** `admin.menus.get`: one menu of the current channel with its nested item tree. */
export const getMenuRoute = base.admin.menus.get.handler(async ({ input, context }) => {
  const menu = await getMenu(context.ctx, input.handle)
  if (!menu) throw new ORPCError("NOT_FOUND", { message: "menu not found" })
  return menu
})
