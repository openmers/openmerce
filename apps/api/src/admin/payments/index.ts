import { contract, RpcError } from "@openmers/contract"
import {
  capturePayment,
  confirmBankTransfer,
  listMethodMismatches,
  listPendingTransfers,
  refundPayment,
} from "@openmers/core"
import { Hono } from "hono"
import { fromContract, guardOf } from "../../rpc/adminRoute"
import type { ApiContext } from "../../rpc/base"
import type { RpcEnv } from "../../rpc/context"
import { adminScope } from "../accessScope"
import { adminCtx } from "../commerceCtx"
import { assertChildOrderAccess } from "../orderAccess"

const capture = fromContract(contract.admin.payments.capture)
const refund = fromContract(contract.admin.payments.refund)
const confirmTransfer = fromContract(contract.admin.payments.confirmTransfer)
const pendingTransfers = guardOf(contract.admin.payments.pendingTransfers)
const methodMismatches = guardOf(contract.admin.payments.methodMismatches)

/**
 * Pending transfers and mismatch rows are reservations with no order yet, so the orders policy cannot
 * match them; an admin under any orders policy sees none and cannot confirm one.
 * shortcut: all-or-nothing, upgrade by matching the policy fields against the reservation snapshot.
 */
async function unrestrictedOrders(context: ApiContext): Promise<boolean> {
  return (await adminScope(context, "orders")).kind === "allowAll"
}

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
    if (!(await unrestrictedOrders(c.var.rpc))) throw new RpcError("NOT_FOUND")
    const { ctx, methodOf } = await adminCtx(c.var.rpc)
    const r = await confirmBankTransfer(ctx, {
      reservationPublicId: c.req.valid("json").reservation,
      methodOf,
    })
    return c.json({ order: r.orderPublicId, number: r.number, created: r.created }, 200)
  })
  .post("/pendingTransfers", pendingTransfers, async (c) => {
    const rpc = c.var.rpc
    if (!(await unrestrictedOrders(rpc))) return c.json({ items: [] }, 200)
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
    if (!(await unrestrictedOrders(rpc))) return c.json({ items: [] }, 200)
    const items = await listMethodMismatches(rpc.platform, { channelId: rpc.ctx.channel.id })
    return c.json({ items }, 200)
  })
