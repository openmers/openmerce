import { listApps } from "@openmers/core"
import { base } from "../../orpc/base"
import { appView } from "./view"

/** `admin.apps.list`: newest first; uninstalled rows stay visible as history. */
export const listAppsRoute = base.admin.apps.list.handler(async ({ context }) => ({
  items: (await listApps(context.ctx.platform)).map(appView),
}))
