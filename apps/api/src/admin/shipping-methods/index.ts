import { createShippingMethodRoute } from "./create"
import { deleteShippingMethodRoute } from "./delete"
import { getShippingMethodRoute } from "./get"
import { listShippingMethodsRoute } from "./list"
import { setShippingMethodChannelsRoute } from "./setChannels"
import { updateShippingMethodRoute } from "./update"

/** Admin shipping methods router: same shape as the contract (`contract.admin.shippingMethods`). */
export const shippingMethodsRouter = {
  list: listShippingMethodsRoute,
  get: getShippingMethodRoute,
  create: createShippingMethodRoute,
  update: updateShippingMethodRoute,
  delete: deleteShippingMethodRoute,
  setChannels: setShippingMethodChannelsRoute,
}
