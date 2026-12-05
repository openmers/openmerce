import { installPrivateAppRoute } from "./installPrivate"
import { listAppsRoute } from "./list"
import { sessionTokenRoute } from "./sessionToken"
import { uninstallAppRoute } from "./uninstall"

/** Admin apps router: same shape as `contract.admin.apps`. */
export const appsRouter = {
  list: listAppsRoute,
  installPrivate: installPrivateAppRoute,
  uninstall: uninstallAppRoute,
  sessionToken: sessionTokenRoute,
}
