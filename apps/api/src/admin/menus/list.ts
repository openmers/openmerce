import { listMenus } from "@openmers/core"
import { base } from "../../orpc/base"

/** `admin.menus.list`: keyset page of the current channel's menus. */
export const listMenusRoute = base.admin.menus.list.handler(async ({ input, context }) =>
  listMenus(context.ctx, input),
)
