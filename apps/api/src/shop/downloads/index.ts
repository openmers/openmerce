import { contract, RpcError } from "@openmers/contract"
import { claimDownload, getGuestOrder, getOrder, listDownloads } from "@openmers/core"
import { Hono } from "hono"
import type { ApiContext } from "../../rpc/base"
import { type RpcEnv, shopContext } from "../../rpc/context"
import { shopInput, shopOutput } from "../../rpc/shopRoute"
import { requireCustomer } from "../account/requireCustomer"

const shape = contract.shop.downloads
const listOut = shopOutput(shape.list)
const claimOut = shopOutput(shape.claim)

/** Guest token → its order's public id; unknown or revoked token is 404. */
async function guestOrderId(context: ApiContext, token: string): Promise<string> {
  const order = await getGuestOrder(context.platform, { token, channelId: context.ctx.channel.id })
  if (!order) throw new RpcError("NOT_FOUND")
  return order.publicId
}

/**
 * Shop digital downloads (`/rpc/shop/downloads/*`). Ownership follows `shop.orders`: a customer reads
 * their own orders only (another customer's is 404), a guest needs the `otk_…` token. `list` grants
 * missing entitlements lazily; `claim` counts one download and returns a short-lived signed link.
 */
export const downloadsRoutes = new Hono<RpcEnv>()
  .use(shopContext)
  .post("/list", shopInput(shape.list), async (c) => {
    const context = c.var.rpc
    const input = c.req.valid("json")
    const channelId = context.ctx.channel.id
    let orderPublicId: string
    if ("token" in input) {
      orderPublicId = await guestOrderId(context, input.token)
    } else {
      const order = await getOrder(context.platform, {
        orderPublicId: input.orderId,
        channelId,
        customerId: requireCustomer(context).id,
      })
      if (!order) throw new RpcError("NOT_FOUND")
      orderPublicId = order.publicId
    }
    const items = await listDownloads(context.ctx, { orderPublicId, channelId })
    return c.json(
      listOut({ items: items.map(({ publicId, ...rest }) => ({ id: publicId, ...rest })) }),
      200,
    )
  })
  .post("/claim", shopInput(shape.claim), async (c) => {
    const context = c.var.rpc
    const { id, token } = c.req.valid("json")
    const channelId = context.ctx.channel.id
    const ownership =
      token === undefined
        ? { channelId, customerId: requireCustomer(context).id }
        : { channelId, orderPublicId: await guestOrderId(context, token) }
    return c.json(claimOut(await claimDownload(context.ctx, id, ownership)), 200)
  })
