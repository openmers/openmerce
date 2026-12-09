import { deleteMenuRoute } from "./delete"
import { getMenuRoute } from "./get"
import { listMenusRoute } from "./list"
import { setMenuRoute } from "./set"

/** Admin menus router: same shape as the contract (`contract.admin.menus`). */
export const menusRouter = {
  list: listMenusRoute,
  get: getMenuRoute,
  set: setMenuRoute,
  delete: deleteMenuRoute,
}
