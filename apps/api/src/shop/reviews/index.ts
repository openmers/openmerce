import { contract, RpcError } from "@openmers/contract"
import {
  assertReviewsEnabled,
  createReview,
  getProductRatingSummaries,
  getProductRatingSummary,
  listProductReviews,
} from "@openmers/core"
import { Hono } from "hono"
import { type RpcEnv, shopContext } from "../../rpc/context"
import { shopInput, shopOutput } from "../../rpc/shopRoute"
import { requireCustomer } from "../account/requireCustomer"

const shape = contract.shop.reviews
const listOut = shopOutput(shape.list)
const summariesOut = shopOutput(shape.summaries)

/**
 * Product reviews (`/rpc/shop/reviews/*`): thin handlers over `core`; a disabled app answers 404.
 * The list output is parsed through the contract, so only public review fields leave the server.
 * Summaries are the exception: cards simply lose their stars when the app is off, so that route
 * returns `items: []` instead of 404.
 */
export const reviewsRoutes = new Hono<RpcEnv>()
  .use(shopContext)
  // Before the sign-in check: a disabled app must look disabled to signed-out visitors too.
  .use(async (c, next) => {
    if (c.req.path.endsWith("/summaries")) return next()
    await assertReviewsEnabled(c.var.rpc.platform.db)
    await next()
  })
  .post("/summaries", shopInput(shape.summaries), async (c) => {
    const context = c.var.rpc
    const items = await getProductRatingSummaries(context.platform, {
      channelId: context.ctx.channel.id,
      productIds: c.req.valid("json").productIds,
    })
    return c.json(summariesOut({ items }), 200)
  })
  .post("/list", shopInput(shape.list), async (c) => {
    const context = c.var.rpc
    const input = c.req.valid("json")
    const ref = { channelId: context.ctx.channel.id, productId: input.productId }
    const [page, summary] = await Promise.all([
      listProductReviews(context.platform, { ...ref, cursor: input.cursor, limit: input.limit }),
      getProductRatingSummary(context.platform, ref),
    ])
    return c.json(listOut({ ...page, summary }), 200)
  })
  .post("/create", shopInput(shape.create), async (c) => {
    const context = c.var.rpc
    const customer = requireCustomer(context)
    // Per-customer budget on top of the per-client one of the rate limit middleware.
    const limit = await context.platform.rateLimit(`review:customer:${customer.id}`)
    if (!limit.ok) throw new RpcError("RATE_LIMITED", { message: "too many reviews" })
    const created = await createReview(
      context.platform,
      { customerId: customer.id, channelId: context.ctx.channel.id },
      { ...c.req.valid("json"), locale: context.ctx.lang },
      context.ctx.now,
    )
    return c.json(created, 200)
  })
