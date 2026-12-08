import {
  approveReturn,
  getOrder,
  getReturn,
  listReturns,
  manualRefundDue,
  type ReturnSummary,
  type ReturnView,
  receiveReturn,
  rejectReturn,
  requestReturn,
  setReturnShipment,
} from "@openmers/core"
import { ORPCError } from "@orpc/server"
import { type ApiContext, base } from "../../orpc/base"
import { adminScope } from "../accessScope"
import { adminCtx } from "../commerceCtx"
import { returnsSettingsRouter } from "./settings"

function summary({ publicId, orderPublicId, ...rest }: ReturnSummary) {
  return { id: publicId, orderId: orderPublicId, ...rest }
}

function view({ publicId, orderPublicId, lines, ...rest }: ReturnView) {
  return {
    id: publicId,
    orderId: orderPublicId,
    ...rest,
    lines: lines.map((line) => ({
      orderLineId: line.orderLinePublicId,
      quantity: line.quantity,
      restockable: line.restockable,
    })),
  }
}

/** A return whose order is outside the channel or the admin's orders policy reads as 404. */
async function visibleReturn(context: ApiContext, id: string): Promise<ReturnView> {
  const channelId = context.ctx.channel.id
  const item = await getReturn({ platform: context.platform, channelId }, id)
  await assertOrder(context, item.orderPublicId)
  return item
}

async function assertOrder(context: ApiContext, orderPublicId: string): Promise<void> {
  const order = await getOrder(context.platform, {
    orderPublicId,
    channelId: context.ctx.channel.id,
    scope: await adminScope(context, "orders"),
  })
  if (!order) throw new ORPCError("NOT_FOUND")
}

/** Channel- and policy-scoped list; a hidden `orderId` reads as 404. */
const list = base.admin.returns.list.handler(async ({ input, context }) => {
  if (input.orderId) await assertOrder(context, input.orderId)
  const page = await listReturns(
    { platform: context.platform, channelId: context.ctx.channel.id },
    {
      orderPublicId: input.orderId,
      state: input.state,
      cursor: input.cursor,
      limit: input.limit,
      scope: await adminScope(context, "orders"),
    },
  )
  return { items: page.items.map(summary), nextCursor: page.nextCursor }
})

const get = base.admin.returns.get.handler(async ({ input, context }) => {
  const item = await visibleReturn(context, input.id)
  const { methodOf } = await adminCtx(context)
  const due = await manualRefundDue(context.platform, {
    returnPublicId: input.id,
    methodOf,
  })
  return {
    return: view(item),
    manualRefund: due ? { paymentId: due.paymentPublicId, amount: due.amount } : null,
  }
})

/** Merchant-initiated return; the admin's channel and policy scope must reach the order first. */
const create = base.admin.returns.create.handler(async ({ input, context }) => {
  await assertOrder(context, input.orderId)
  const { ctx } = await adminCtx(context)
  const result = await requestReturn(ctx, {
    orderPublicId: input.orderId,
    lines: input.lines.map((line) => ({
      orderLinePublicId: line.orderLineId,
      quantity: line.quantity,
      restockable: line.restockable,
    })),
    kind: input.kind,
    reason: input.reason,
    noticeChannel: input.noticeChannel,
    byMerchant: true,
    autoApprove: input.autoApprove,
  })
  return { id: result.publicId }
})

const approve = base.admin.returns.approve.handler(async ({ input, context }) => {
  await visibleReturn(context, input.id)
  const { ctx } = await adminCtx(context)
  await approveReturn(ctx, { returnPublicId: input.id })
  return { ok: true as const }
})

const reject = base.admin.returns.reject.handler(async ({ input, context }) => {
  await visibleReturn(context, input.id)
  const { ctx } = await adminCtx(context)
  await rejectReturn(ctx, { returnPublicId: input.id })
  return { ok: true as const }
})

const receive = base.admin.returns.receive.handler(async ({ input, context }) => {
  await visibleReturn(context, input.id)
  const { ctx } = await adminCtx(context)
  await receiveReturn(ctx, {
    returnPublicId: input.id,
    restock: input.restock?.map((line) => ({
      orderLinePublicId: line.orderLineId,
      restockable: line.restockable,
    })),
  })
  return { ok: true as const }
})

const setShipment = base.admin.returns.setShipment.handler(async ({ input, context }) => {
  await visibleReturn(context, input.id)
  const { ctx } = await adminCtx(context)
  await setReturnShipment(ctx, {
    returnPublicId: input.id,
    returnCode: input.returnCode,
    carrier: input.carrier,
    trackingNumber: input.trackingNumber,
    status: input.status,
  })
  return { ok: true as const }
})

/** Admin returns router: same shape as `contract.admin.returns`. */
export const returnsRouter = {
  settings: returnsSettingsRouter,
  list,
  get,
  create,
  approve,
  reject,
  receive,
  setShipment,
}
