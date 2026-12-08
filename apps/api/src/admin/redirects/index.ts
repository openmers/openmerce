import { createRedirectRoute } from "./create"
import { deleteRedirectRoute } from "./delete"
import { importRedirectsRoute } from "./import"
import { listRedirectsRoute } from "./list"

/** Admin redirects router: same shape as the contract (`contract.admin.redirects`). */
export const redirectsRouter = {
  list: listRedirectsRoute,
  create: createRedirectRoute,
  delete: deleteRedirectRoute,
  import: importRedirectsRoute,
}
