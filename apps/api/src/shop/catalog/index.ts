import { Hono } from "hono"
import { type RpcEnv, shopContext } from "../../rpc/context"
import { channelInfoRoute } from "./channelInfo"
import { collectionRoute } from "./collection"
import { facetsRoute } from "./facets"
import { legalPagesRoute } from "./legalPages"
import { listRoute } from "./list"
import { menuRoute } from "./menu"
import { pageRoute } from "./page"
import { postRoute } from "./post"
import { postsRoute } from "./posts"
import { postTagRoute } from "./postTag"
import { productRoute } from "./product"
import { redirectRoute } from "./redirect"
import { resolveSlugRoute } from "./resolveSlug"
import { searchRoute } from "./search"
import { sitemapRoute } from "./sitemap"

/**
 * Shop catalog and blog reads (`GET /api/catalog/*`): cacheable, anonymous-segment GETs whose input is
 * the query string. Handlers only read the read model through the read session.
 */
export const catalogRoutes = new Hono<RpcEnv>()
  .use(shopContext)
  .route("/", channelInfoRoute)
  .route("/", listRoute)
  .route("/", facetsRoute)
  .route("/", searchRoute)
  .route("/", productRoute)
  .route("/", collectionRoute)
  .route("/", pageRoute)
  .route("/", menuRoute)
  .route("/", legalPagesRoute)
  .route("/", postRoute)
  .route("/", postsRoute)
  .route("/", postTagRoute)
  .route("/", resolveSlugRoute)
  .route("/", redirectRoute)
  .route("/", sitemapRoute)
