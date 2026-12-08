import {
  getOrder,
  listReturns,
  type ReturnCtx,
  type ReturnSummary,
  requestReturn,
  resolveReturnSettings,
} from "@openmers/core"
import { ORPCError } from "@orpc/server"
import { base } from "../../orpc/base"
import { requireIdempotencyKey, withIdempotency } from "../../orpc/idempotency"
import { requireCustomer } from "../account/requireCustomer"

function summary({ publicId, orderPublicId, ...rest }: ReturnSummary) {
  return { id: publicId, orderId: orderPublicId, ...rest }
}

/** Same order access as `shop.orders`: the customer filter makes another customer's order 404. */
const request = base.shop.returns.request.handler(async ({ input, context }) => {
  const customer = requireCustomer(context)
  const key = requireIdempotencyKey(context)
  return withIdempotency(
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
      const result = await requestReturn(ctx, {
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
      return { id: result.publicId }
    },
  )
})

const list = base.shop.returns.list.handler(async ({ input, context }) => {
  const customer = requireCustomer(context)
  const order = await getOrder(context.platform, {
    orderPublicId: input.orderId,
    channelId: context.ctx.channel.id,
    customerId: customer.id,
  })
  if (!order) throw new ORPCError("NOT_FOUND")
  const page = await listReturns(
    { platform: context.platform, channelId: context.ctx.channel.id },
    { orderPublicId: input.orderId },
  )
  return { items: page.items.map(summary) }
})

/** Storefront-safe return settings; admin-only flags stay out. */
const settings = base.shop.returns.settings.handler(async ({ context }) => {
  const { maxDays, description, customerCanRequest } = await resolveReturnSettings(
    context.platform.db,
    context.ctx.channel.id,
  )
  return { maxDays, description, customerCanRequest }
})

/** Shop returns router: same shape as `contract.shop.returns`. */
export const returnsRouter = { request, list, settings }
