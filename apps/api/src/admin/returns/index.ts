import { contract } from "@openmers/contract"
import {
  approveReturn,
  getReturn,
  listReturns,
  manualRefundDue,
  type ReturnSummary,
  type ReturnView,
  receiveReturn,
  rejectReturn,
  requestReturn,
  resolveReturnSettings,
  setReturnShipment,
  updateReturnSettings,
} from "@openmers/core"
import { Hono } from "hono"
import { fromContract, guardOf } from "../../rpc/adminRoute"
import type { ApiContext } from "../../rpc/base"
import type { RpcEnv } from "../../rpc/context"
import { adminScope } from "../accessScope"
import { adminCtx } from "../commerceCtx"
import { assertOrderAccess } from "../orderAccess"

const settingsGet = guardOf(contract.admin.returns.settings.get)
const settingsUpdate = fromContract(contract.admin.returns.settings.update)
const list = fromContract(contract.admin.returns.list)
const get = fromContract(contract.admin.returns.get)
const create = fromContract(contract.admin.returns.create)
const approve = fromContract(contract.admin.returns.approve)
const reject = fromContract(contract.admin.returns.reject)
const receive = fromContract(contract.admin.returns.receive)
const setShipment = fromContract(contract.admin.returns.setShipment)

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
  await assertOrderAccess(context, item.orderPublicId)
  return item
}

/**
 * Admin returns (`/rpc/admin/returns/*`): channel-scoped like orders; every write is audited in core.
 * A hidden `orderId` reads as 404.
 */
export const returnsRoutes = new Hono<RpcEnv>()
  .post("/settings/get", settingsGet, async (c) =>
    c.json(await resolveReturnSettings(c.var.rpc.platform.db, c.var.rpc.ctx.channel.id), 200),
  )
  .post("/settings/update", settingsUpdate.guard, settingsUpdate.input, async (c) =>
    c.json(
      await updateReturnSettings(
        {
          platform: c.var.rpc.platform,
          channelId: c.var.rpc.ctx.channel.id,
          now: c.var.rpc.now,
          actor: c.var.rpc.ctx.actor,
        },
        c.req.valid("json"),
      ),
      200,
    ),
  )
  .post("/list", list.guard, list.input, async (c) => {
    const input = c.req.valid("json")
    const context = c.var.rpc
    if (input.orderId) await assertOrderAccess(context, input.orderId)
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
    return c.json({ items: page.items.map(summary), nextCursor: page.nextCursor }, 200)
  })
  .post("/get", get.guard, get.input, async (c) => {
    const context = c.var.rpc
    const input = c.req.valid("json")
    const item = await visibleReturn(context, input.id)
    const { methodOf } = await adminCtx(context)
    const due = await manualRefundDue(context.platform, {
      returnPublicId: input.id,
      methodOf,
    })
    return c.json(
      {
        return: view(item),
        manualRefund: due ? { paymentId: due.paymentPublicId, amount: due.amount } : null,
      },
      200,
    )
  })
  .post("/create", create.guard, create.input, async (c) => {
    const context = c.var.rpc
    const input = c.req.valid("json")
    await assertOrderAccess(context, input.orderId)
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
    return c.json({ id: result.publicId }, 200)
  })
  .post("/approve", approve.guard, approve.input, async (c) => {
    const context = c.var.rpc
    await visibleReturn(context, c.req.valid("json").id)
    const { ctx } = await adminCtx(context)
    await approveReturn(ctx, { returnPublicId: c.req.valid("json").id })
    return c.json({ ok: true as const }, 200)
  })
  .post("/reject", reject.guard, reject.input, async (c) => {
    const context = c.var.rpc
    const input = c.req.valid("json")
    await visibleReturn(context, input.id)
    const { ctx } = await adminCtx(context)
    await rejectReturn(ctx, { returnPublicId: input.id, reason: input.reason })
    return c.json({ ok: true as const }, 200)
  })
  .post("/receive", receive.guard, receive.input, async (c) => {
    const context = c.var.rpc
    const input = c.req.valid("json")
    await visibleReturn(context, input.id)
    const { ctx } = await adminCtx(context)
    await receiveReturn(ctx, {
      returnPublicId: input.id,
      restock: input.restock?.map((line) => ({
        orderLinePublicId: line.orderLineId,
        restockable: line.restockable,
      })),
    })
    return c.json({ ok: true as const }, 200)
  })
  .post("/setShipment", setShipment.guard, setShipment.input, async (c) => {
    const context = c.var.rpc
    const input = c.req.valid("json")
    await visibleReturn(context, input.id)
    const { ctx } = await adminCtx(context)
    await setReturnShipment(ctx, {
      returnPublicId: input.id,
      returnCode: input.returnCode,
      carrier: input.carrier,
      trackingNumber: input.trackingNumber,
      status: input.status,
    })
    return c.json({ ok: true as const }, 200)
  })
