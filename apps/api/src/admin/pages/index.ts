import { createPageRoute } from "./create"
import { deletePageRoute } from "./delete"
import { getPageRoute } from "./get"
import { legalTemplatesRoute } from "./legalTemplates"
import { listPagesRoute } from "./list"
import { setPageChannelsRoute } from "./setChannels"
import { updatePageRoute } from "./update"

/** Admin pages router: same shape as the contract (`contract.admin.pages`). */
export const pagesRouter = {
  list: listPagesRoute,
  get: getPageRoute,
  legalTemplates: legalTemplatesRoute,
  create: createPageRoute,
  update: updatePageRoute,
  delete: deletePageRoute,
  setChannels: setPageChannelsRoute,
}
