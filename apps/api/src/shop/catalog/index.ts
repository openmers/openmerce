import { getChannelInfo } from "./channelInfo"
import { getCatalogCollection } from "./collection"
import { listCatalogFacets } from "./facets"
import { listCatalog } from "./list"
import { getCatalogMenu } from "./menu"
import { getCatalogPage } from "./page"
import { getCatalogPost } from "./post"
import { listCatalogPosts } from "./posts"
import { getCatalogPostTag } from "./postTag"
import { getCatalogProduct } from "./product"
import { getCatalogRedirect } from "./redirect"
import { resolveCatalogSlug } from "./resolveSlug"
import { searchCatalog } from "./search"
import { getCatalogSitemap } from "./sitemap"

/** Shop catalog router: same shape as `contract.shop.catalog`; handlers only call `catalogIndex`. */
export const catalogRouter = {
  channelInfo: getChannelInfo,
  list: listCatalog,
  facets: listCatalogFacets,
  search: searchCatalog,
  product: getCatalogProduct,
  collection: getCatalogCollection,
  page: getCatalogPage,
  menu: getCatalogMenu,
  post: getCatalogPost,
  posts: listCatalogPosts,
  postTag: getCatalogPostTag,
  resolveSlug: resolveCatalogSlug,
  redirect: getCatalogRedirect,
  sitemap: getCatalogSitemap,
}
