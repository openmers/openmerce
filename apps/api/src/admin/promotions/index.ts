import { createPromotionRoute } from "./create"
import { deletePromotionRoute } from "./delete"
import { getPromotionRoute } from "./get"
import { listPromotionsRoute } from "./list"
import { setPromotionChannelsRoute } from "./setChannels"
import { updatePromotionRoute } from "./update"

/** Admin promotions router: same shape as the contract (`contract.admin.promotions`). */
export const promotionsRouter = {
  list: listPromotionsRoute,
  get: getPromotionRoute,
  create: createPromotionRoute,
  update: updatePromotionRoute,
  delete: deletePromotionRoute,
  setChannels: setPromotionChannelsRoute,
}
