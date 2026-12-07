import { createFacetRoute } from "./create"
import { deleteFacetRoute } from "./delete"
import { getFacetRoute } from "./get"
import { listFacetsRoute } from "./list"
import { setFacetChannelsRoute } from "./setChannels"
import { updateFacetRoute } from "./update"
import { createFacetValueRoute } from "./values/create"
import { deleteFacetValueRoute } from "./values/delete"
import { setFacetValueChannelsRoute } from "./values/setChannels"
import { updateFacetValueRoute } from "./values/update"

/** Admin facets router: same shape as the contract (`contract.admin.facets`). */
export const facetsRouter = {
  list: listFacetsRoute,
  get: getFacetRoute,
  create: createFacetRoute,
  update: updateFacetRoute,
  delete: deleteFacetRoute,
  setChannels: setFacetChannelsRoute,
  values: {
    create: createFacetValueRoute,
    update: updateFacetValueRoute,
    delete: deleteFacetValueRoute,
    setChannels: setFacetValueChannelsRoute,
  },
}
