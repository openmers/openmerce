import { contract, RpcError } from "@openmers/contract"
import {
  assertBackInStockEnabled,
  BackInStockError,
  getAccountProfile,
  normalizeBackInStockEmail,
  subscribeBackInStock,
} from "@openmers/core"
import { Hono } from "hono"
import { type RpcEnv, shopContext } from "../../rpc/context"
import { shopInput } from "../../rpc/shopRoute"

const shape = contract.shop.backInStock

/**
 * Back-in-stock sign-up (`/rpc/shop/backInStock/*`): public, limited per client by the `form` route
 * group and per address here. A disabled app answers 404 before anything else.
 */
export const backInStockRoutes = new Hono<RpcEnv>()
  .use(shopContext)
  .use(async (c, next) => {
    await assertBackInStockEnabled(c.var.rpc.platform.db)
    await next()
  })
  .post("/status", async (c) => {
    const context = c.var.rpc
    const profile = context.customer
      ? await getAccountProfile(context.platform, context.customer.id)
      : null
    return c.json({ email: profile?.email ?? null }, 200)
  })
  .post("/subscribe", shopInput(shape.subscribe), async (c) => {
    const context = c.var.rpc
    const input = c.req.valid("json")
    const email = normalizeBackInStockEmail(input.email)
    const limit = await context.platform.rateLimit(`backInStock:email:${email}`)
    if (!limit.ok) throw new RpcError("RATE_LIMITED", { message: "too many sign-ups" })
    try {
      await subscribeBackInStock(
        context.platform,
        {
          channelId: context.ctx.channel.id,
          variantId: input.variantId,
          email,
          locale: context.ctx.lang,
          customerId: context.customer?.id,
        },
        context.ctx.now,
      )
    } catch (error) {
      // A full list must look like success: the answer may not reveal what an address signed up for.
      if (!(error instanceof BackInStockError && error.code === "LIMIT_EXCEEDED")) throw error
    }
    return c.json({ ok: true as const }, 200)
  })
