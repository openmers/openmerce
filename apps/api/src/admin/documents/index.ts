import { generateDocument, generatePackingSlips, getOrder } from "@openmers/core"
import { ORPCError } from "@orpc/server"
import { base } from "../../orpc/base"
import { adminScope } from "../accessScope"

/** Channel- and record-scoped like `admin.orders.get`; another channel's order reads as missing. */
const get = base.admin.documents.get.handler(async ({ input, context }) => {
  const order = await getOrder(context.platform, {
    orderPublicId: input.orderId,
    channelId: context.ctx.channel.id,
    scope: await adminScope(context, "orders"),
  })
  if (!order) throw new ORPCError("NOT_FOUND")
  const channelName = context.ctx.channel.statementName ?? context.ctx.channel.code
  return generateDocument(context.ctx, { kind: input.kind, order, channelName })
})

/** One HTML document with a packing slip per order; every id must be visible or nothing is written. */
const batch = base.admin.documents.batch.handler(async ({ input, context }) => {
  const orders = []
  for (const orderId of input.orderIds) {
    const order = await getOrder(context.platform, {
      orderPublicId: orderId,
      channelId: context.ctx.channel.id,
      scope: await adminScope(context, "orders"),
    })
    if (!order) throw new ORPCError("NOT_FOUND")
    orders.push(order)
  }
  const channelName = context.ctx.channel.statementName ?? context.ctx.channel.code
  return generatePackingSlips(context.ctx, { orders, channelName })
})

export const documentsRouter = { get, batch }
