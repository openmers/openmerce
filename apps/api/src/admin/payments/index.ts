import { contract } from "@openmers/contract"
import {
  capturePayment,
  confirmBankTransfer,
  listMethodMismatches,
  listPendingTransfers,
  refundPayment,
} from "@openmers/core"
import { Hono } from "hono"
import { fromContract, guardOf } from "../../rpc/adminRoute"
import type { RpcEnv } from "../../rpc/context"
import { adminCtx } from "../commerceCtx"
import { assertChildOrderAccess } from "../orderAccess"

const capture = fromContract(contract.admin.payments.capture)
const refund = fromContract(contract.admin.payments.refund)
const confirmTransfer = fromContract(contract.admin.payments.confirmTransfer)
const pendingTransfers = guardOf(contract.admin.payments.pendingTransfers)
const methodMismatches = guardOf(contract.admin.payments.methodMismatches)

/** Admin payments (`/rpc/admin/payments/*`): capture, refund and bank-transfer confirmation. */
export const paymentsRoutes = new Hono<RpcEnv>()
  .post("/capture", capture.guard, capture.input, async (c) => {
    const context = c.var.rpc
    const input = c.req.valid("json")
    await assertChildOrderAccess(context, "payment", input.id)
    const { ctx, methodOf } = await adminCtx(context)
    const r = await capturePayment(ctx, {
      paymentPublicId: input.id,
      amount: input.amount,
      methodOf,
    })
    return c.json({ ok: true as const, state: r.state }, 200)
  })
  .post("/refund", refund.guard, refund.input, async (c) => {
    const context = c.var.rpc
    const input = c.req.valid("json")
    await assertChildOrderAccess(context, "payment", input.id)
    const { ctx, methodOf } = await adminCtx(context)
    const r = await refundPayment(ctx, {
      paymentPublicId: input.id,
      amount: input.amount,
      idempotencyKey: input.idempotencyKey,
      reason: input.reason,
      methodOf,
    })
    return c.json({ refund: r.refundPublicId, state: r.state }, 200)
  })
  .post("/confirmTransfer", confirmTransfer.guard, confirmTransfer.input, async (c) => {
    const { ctx, methodOf } = await adminCtx(c.var.rpc)
    const r = await confirmBankTransfer(ctx, {
      reservationPublicId: c.req.valid("json").reservation,
      methodOf,
    })
    return c.json({ order: r.orderPublicId, number: r.number, created: r.created }, 200)
  })
  .post("/pendingTransfers", pendingTransfers, async (c) => {
    const rpc = c.var.rpc
    const config = await rpc.commerce.get(rpc.now)
    const methodIds = config.payments
      .all()
      .filter((m) => m.handler.kind === "manual" && !m.handler.settleOnConfirm)
      .map((m) => m.id)
    const items = await listPendingTransfers(rpc.platform, {
      channelId: rpc.ctx.channel.id,
      methodIds,
    })
    return c.json({ items }, 200)
  })
  .post("/methodMismatches", methodMismatches, async (c) => {
    const rpc = c.var.rpc
    const items = await listMethodMismatches(rpc.platform, { channelId: rpc.ctx.channel.id })
    return c.json({ items }, 200)
  })
