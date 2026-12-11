import { contract } from "@openmers/contract"
import {
  addToWishlist,
  assertWishlistEnabled,
  listWishlist,
  removeFromWishlist,
} from "@openmers/core"
import { Hono } from "hono"
import type { ApiContext } from "../../rpc/base"
import { type RpcEnv, shopContext } from "../../rpc/context"
import { shopInput } from "../../rpc/shopRoute"
import { requireCustomer } from "../account/requireCustomer"

const shape = contract.shop.wishlist

/** The list owner always comes from the session, never from input. */
function ownerOf(context: ApiContext) {
  return { customerId: requireCustomer(context).id, channelId: context.ctx.channel.id }
}

/** Favourites (`/rpc/shop/wishlist/*`): thin handlers over `core`; a disabled app answers 404. */
export const wishlistRoutes = new Hono<RpcEnv>()
  .use(shopContext)
  // Before the sign-in check: a disabled app must look disabled to signed-out visitors too.
  .use(async (c, next) => {
    await assertWishlistEnabled(c.var.rpc.platform.db)
    await next()
  })
  .post("/list", async (c) => {
    const context = c.var.rpc
    return c.json({ items: await listWishlist(context.platform, ownerOf(context)) }, 200)
  })
  .post("/add", shopInput(shape.add), async (c) => {
    const context = c.var.rpc
    await addToWishlist(context.platform, ownerOf(context), c.req.valid("json"), context.ctx.now)
    return c.json({ ok: true as const }, 200)
  })
  .post("/remove", shopInput(shape.remove), async (c) => {
    const context = c.var.rpc
    return c.json(
      await removeFromWishlist(context.platform, ownerOf(context), c.req.valid("json")),
      200,
    )
  })
