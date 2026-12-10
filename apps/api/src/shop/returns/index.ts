import { contract } from "@openmers/contract"
import {
  getOrder,
  listReturns,
  type ReturnCtx,
  type ReturnSummary,
  requestReturn,
  resolveReturnSettings,
} from "@openmers/core"
import { ORPCError } from "@orpc/server"
import { Hono } from "hono"
import { requireIdempotencyKey, withIdempotency } from "../../orpc/idempotency"
import { type RpcEnv, shopContext } from "../../rpc/context"
import { shopInput, shopOutput } from "../../rpc/shopRoute"
import { requireCustomer } from "../account/requireCustomer"

const shape = contract.shop.returns
const listOut = shopOutput(shape.list)

function summary({ publicId, orderPublicId, ...rest }: ReturnSummary) {
  return { id: publicId, orderId: orderPublicId, ...rest }
}

/**
 * Shop returns (`/rpc/shop/returns/*`). Same order access as `shop.orders`: the customer filter makes
 * another customer's order 404. `request` needs an `Idempotency-Key`; `settings` is storefront-safe
 * (admin-only flags stay out).
 */
export const returnsRoutes = new Hono<RpcEnv>()
  .use(shopContext)
  .post("/request", shopInput(shape.request), async (c) => {
    const context = c.var.rpc
    const input = c.req.valid("json")
    const customer = requireCustomer(context)
    const key = requireIdempotencyKey(context)
    const result = await withIdempotency(
      context,
      { actorType: "customer", actorId: customer.id, key },
      input,
      async () => {
        const ctx: ReturnCtx = {
          platform: context.ctx.platform,
          now: context.ctx.now,
          actor: context.ctx.actor,
          requestId: context.ctx.requestId,
          channelId: context.ctx.channel.id,
        }
        const created = await requestReturn(ctx, {
          orderPublicId: input.orderId,
          customerId: customer.id,
          lines: input.lines.map((line) => ({
            orderLinePublicId: line.orderLineId,
            quantity: line.quantity,
          })),
          kind: input.kind,
          reason: input.reason,
          noticeChannel: "form",
        })
        return { id: created.publicId }
      },
    )
    return c.json(result, 200)
  })
  .post("/list", shopInput(shape.list), async (c) => {
    const context = c.var.rpc
    const { orderId } = c.req.valid("json")
    const customer = requireCustomer(context)
    const order = await getOrder(context.platform, {
      orderPublicId: orderId,
      channelId: context.ctx.channel.id,
      customerId: customer.id,
    })
    if (!order) throw new ORPCError("NOT_FOUND")
    const page = await listReturns(
      { platform: context.platform, channelId: context.ctx.channel.id },
      { orderPublicId: orderId },
    )
    return c.json(listOut({ items: page.items.map(summary) }), 200)
  })
  .post("/settings", async (c) => {
    const { maxDays, description, customerCanRequest } = await resolveReturnSettings(
      c.var.rpc.platform.db,
      c.var.rpc.ctx.channel.id,
    )
    return c.json({ maxDays, description, customerCanRequest }, 200)
  })
