import { installPrivateAppRoute } from "./installPrivate"
import { listAppsRoute } from "./list"
import { resumeWebhooksRoute } from "./resumeWebhooks"
import { sessionTokenRoute } from "./sessionToken"
import { uninstallAppRoute } from "./uninstall"

/** Admin apps router: same shape as `contract.admin.apps`. */
export const appsRouter = {
  list: listAppsRoute,
  installPrivate: installPrivateAppRoute,
  uninstall: uninstallAppRoute,
  sessionToken: sessionTokenRoute,
  resumeWebhooks: resumeWebhooksRoute,
}
