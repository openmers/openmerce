import { contract } from "@openmers/contract"
import { CUSTOMER_UPLOADS, confirmUpload, createUpload } from "@openmers/core"
import { ORPCError } from "@orpc/server"
import { Hono } from "hono"
import { type RpcEnv, shopContext } from "../../rpc/context"
import { shopInput, shopOutput } from "../../rpc/shopRoute"
import { currentCart } from "../cart/current"

const shape = contract.shop.uploads
const ticketOut = shopOutput(shape.create)

/**
 * Shop uploads (`/rpc/shop/uploads/*`), personalization images of the caller's cart (12-medya).
 * - `create`: a slot of the caller's cart (created if missing); limited per IP by the route group and
 *   per cart here.
 * - `confirm`: only an upload of the caller's own cart; another cart's id is 404.
 */
export const uploadsRoutes = new Hono<RpcEnv>()
  .use(shopContext)
  .post("/create", shopInput(shape.create), async (c) => {
    const context = c.var.rpc
    const input = c.req.valid("json")
    const loaded = await currentCart(context, { create: true })
    if (!loaded) throw new ORPCError("NOT_FOUND", { message: "no cart" })
    const cart = loaded.data.cart
    const limit = await context.platform.rateLimit(`upload:cart:${cart.publicId}`)
    if (!limit.ok) throw new ORPCError("RATE_LIMITED", { message: "too many uploads" })
    const ticket = await createUpload(context.ctx, {
      mime: input.mime,
      bytes: input.bytes,
      policy: CUSTOMER_UPLOADS,
      bucket: "private",
      prefix: `personalization/${cart.publicId}`,
      owner: { kind: "cart", id: cart.id },
    })
    return c.json(ticketOut(ticket), 200)
  })
  .post("/confirm", shopInput(shape.confirm), async (c) => {
    const context = c.var.rpc
    const loaded = await currentCart(context)
    if (!loaded) throw new ORPCError("NOT_FOUND", { message: "no cart" })
    const r = await confirmUpload(context.ctx, {
      id: c.req.valid("json").id,
      policy: CUSTOMER_UPLOADS,
      owner: { kind: "cart", id: loaded.data.cart.id },
    })
    return c.json(
      { id: r.id, status: r.status, width: r.width, height: r.height, reason: r.reason ?? null },
      200,
    )
  })
