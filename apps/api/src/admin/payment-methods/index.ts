import { createPaymentMethodRoute } from "./create"
import { deletePaymentMethodRoute } from "./delete"
import { getPaymentMethodRoute } from "./get"
import { listPaymentMethodsRoute } from "./list"
import { setPaymentMethodChannelsRoute } from "./setChannels"
import { updatePaymentMethodRoute } from "./update"

/** Admin payment methods router: same shape as the contract (`contract.admin.paymentMethods`). */
export const paymentMethodsRouter = {
  list: listPaymentMethodsRoute,
  get: getPaymentMethodRoute,
  create: createPaymentMethodRoute,
  update: updatePaymentMethodRoute,
  delete: deletePaymentMethodRoute,
  setChannels: setPaymentMethodChannelsRoute,
}
