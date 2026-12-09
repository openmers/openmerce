import { generateDocument, getOrder } from "@openmers/core"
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

export const documentsRouter = { get }
