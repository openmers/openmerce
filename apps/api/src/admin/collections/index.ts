import { createCollectionRoute } from "./create"
import { deleteCollectionRoute } from "./delete"
import { getCollectionRoute } from "./get"
import { listCollectionsRoute } from "./list"
import {
  addCollectionProductsRoute,
  removeCollectionProductsRoute,
  setCollectionProductsRoute,
} from "./membership"
import { moveCollectionRoute } from "./move"
import { setCollectionChannelsRoute } from "./setChannels"
import { updateCollectionRoute } from "./update"

/** Admin collections router: same shape as the contract (`contract.admin.collections`). */
export const collectionsRouter = {
  list: listCollectionsRoute,
  get: getCollectionRoute,
  create: createCollectionRoute,
  update: updateCollectionRoute,
  delete: deleteCollectionRoute,
  move: moveCollectionRoute,
  setChannels: setCollectionChannelsRoute,
  setProducts: setCollectionProductsRoute,
  addProducts: addCollectionProductsRoute,
  removeProducts: removeCollectionProductsRoute,
}
