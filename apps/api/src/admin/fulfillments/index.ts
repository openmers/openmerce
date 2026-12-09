import {
  cancelFulfillment,
  createFulfillment,
  type FulfillmentView,
  listFulfillments,
  markDelivered as markDeliveredCore,
  markShipped as markShippedCore,
} from "@openmers/core"
import { base } from "../../orpc/base"
import { adminScope } from "../accessScope"
import { adminCtx } from "../commerceCtx"
import { assertChildOrderAccess } from "../orderAccess"

function view({ publicId, ...rest }: FulfillmentView) {
  return {
    id: publicId,
    ...rest,
    lines: rest.lines.map((l) => ({ orderLineId: l.orderLinePublicId, quantity: l.quantity })),
  }
}

const list = base.admin.fulfillments.list.handler(async ({ input, context }) => {
  const items = await listFulfillments(context.platform, {
    orderPublicId: input.orderId,
    channelId: context.ctx.channel.id,
    scope: await adminScope(context, "orders"),
  })
  return { items: items.map(view) }
})

const create = base.admin.fulfillments.create.handler(async ({ input, context }) => {
  const { ctx } = await adminCtx(context)
  const result = await createFulfillment(ctx, {
    orderPublicId: input.orderId,
    lines: input.lines.map((l) => ({ orderLinePublicId: l.orderLineId, quantity: l.quantity })),
    carrier: input.carrier,
    trackingNumber: input.trackingNumber,
    scope: await adminScope(context, "orders"),
  })
  return { id: result.publicId }
})

const markShipped = base.admin.fulfillments.markShipped.handler(async ({ input, context }) => {
  await assertChildOrderAccess(context, "fulfillment", input.id)
  const { ctx } = await adminCtx(context)
  await markShippedCore(ctx, {
    fulfillmentPublicId: input.id,
    carrier: input.carrier,
    trackingNumber: input.trackingNumber,
  })
  return { ok: true as const }
})

const markDelivered = base.admin.fulfillments.markDelivered.handler(async ({ input, context }) => {
  await assertChildOrderAccess(context, "fulfillment", input.id)
  const { ctx } = await adminCtx(context)
  await markDeliveredCore(ctx, { fulfillmentPublicId: input.id })
  return { ok: true as const }
})

const cancel = base.admin.fulfillments.cancel.handler(async ({ input, context }) => {
  await assertChildOrderAccess(context, "fulfillment", input.id)
  const { ctx } = await adminCtx(context)
  await cancelFulfillment(ctx, { fulfillmentPublicId: input.id })
  return { ok: true as const }
})

/** Admin fulfillments router: same shape as `contract.admin.fulfillments`. */
export const fulfillmentsRouter = { list, create, markShipped, markDelivered, cancel }
