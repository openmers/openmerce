import { publishBuildRoute } from "./publishBuild"
import { publishSettingsRoute } from "./publishSettings"
import { rollbackRoute } from "./rollback"
import { saveDraftSettingsRoute } from "./saveDraftSettings"
import { themeStateRoute } from "./state"

/** Admin themes router: same shape as `contract.admin.themes`. */
export const themesRouter = {
  state: themeStateRoute,
  saveDraftSettings: saveDraftSettingsRoute,
  publishSettings: publishSettingsRoute,
  publishBuild: publishBuildRoute,
  rollback: rollbackRoute,
}
