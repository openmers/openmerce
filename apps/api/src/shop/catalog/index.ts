import { getChannelInfo } from "./channelInfo"
import { listCatalogFacets } from "./facets"
import { listCatalog } from "./list"
import { getCatalogProduct } from "./product"
import { getCatalogRedirect } from "./redirect"
import { resolveCatalogSlug } from "./resolveSlug"
import { searchCatalog } from "./search"

/** Shop catalog router: same shape as `contract.shop.catalog`; handlers only call `catalogIndex`. */
export const catalogRouter = {
  channelInfo: getChannelInfo,
  list: listCatalog,
  facets: listCatalogFacets,
  search: searchCatalog,
  product: getCatalogProduct,
  resolveSlug: resolveCatalogSlug,
  redirect: getCatalogRedirect,
}
