import { contract, RpcError } from "@openmers/contract"
import {
  buildReturnLabel,
  generateDocument,
  generatePackingSlips,
  getOrder,
  getReturn,
} from "@openmers/core"
import { Hono } from "hono"
import { fromContract } from "../../rpc/adminRoute"
import type { RpcEnv } from "../../rpc/context"
import { adminScope } from "../accessScope"

const get = fromContract(contract.admin.documents.get)
const batch = fromContract(contract.admin.documents.batch)
const returnLabel = fromContract(contract.admin.documents.returnLabel)

/**
 * Admin documents (`/rpc/admin/documents/*`): printable order HTML, channel- and record-scoped like
 * `admin.orders.get`; another channel's order reads as missing.
 */
export const documentsRoutes = new Hono<RpcEnv>()
  .post("/get", get.guard, get.input, async (c) => {
    const context = c.var.rpc
    const input = c.req.valid("json")
    const order = await getOrder(context.platform, {
      orderPublicId: input.orderId,
      channelId: context.ctx.channel.id,
      scope: await adminScope(context, "orders"),
    })
    if (!order) throw new RpcError("NOT_FOUND")
    const channelName = context.ctx.channel.statementName ?? context.ctx.channel.code
    return c.json(
      await generateDocument(context.ctx, { kind: input.kind, order, channelName }),
      200,
    )
  })
  .post("/batch", batch.guard, batch.input, async (c) => {
    const context = c.var.rpc
    const orders = []
    for (const orderId of c.req.valid("json").orderIds) {
      const order = await getOrder(context.platform, {
        orderPublicId: orderId,
        channelId: context.ctx.channel.id,
        scope: await adminScope(context, "orders"),
      })
      if (!order) throw new RpcError("NOT_FOUND")
      orders.push(order)
    }
    const channelName = context.ctx.channel.statementName ?? context.ctx.channel.code
    return c.json(await generatePackingSlips(context.ctx, { orders, channelName }), 200)
  })
  .post("/returnLabel", returnLabel.guard, returnLabel.input, async (c) => {
    const context = c.var.rpc
    const channelId = context.ctx.channel.id
    const item = await getReturn(
      { platform: context.platform, channelId },
      c.req.valid("json").returnId,
    )
    const order = await getOrder(context.platform, {
      orderPublicId: item.orderPublicId,
      channelId,
      scope: await adminScope(context, "orders"),
    })
    if (!order) throw new RpcError("NOT_FOUND")
    const channelName = context.ctx.channel.statementName ?? context.ctx.channel.code
    return c.json(buildReturnLabel(item, order, channelName), 200)
  })
