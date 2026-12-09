import { capturePayment, confirmBankTransfer, refundPayment } from "@openmers/core"
import { base } from "../../orpc/base"
import { adminCtx } from "../commerceCtx"
import { assertChildOrderAccess } from "../orderAccess"

const capture = base.admin.payments.capture.handler(async ({ input, context }) => {
  await assertChildOrderAccess(context, "payment", input.id)
  const { ctx, methodOf } = await adminCtx(context)
  const r = await capturePayment(ctx, {
    paymentPublicId: input.id,
    amount: input.amount,
    methodOf,
  })
  return { ok: true as const, state: r.state }
})

const refund = base.admin.payments.refund.handler(async ({ input, context }) => {
  await assertChildOrderAccess(context, "payment", input.id)
  const { ctx, methodOf } = await adminCtx(context)
  const r = await refundPayment(ctx, {
    paymentPublicId: input.id,
    amount: input.amount,
    idempotencyKey: input.idempotencyKey,
    reason: input.reason,
    methodOf,
  })
  return { refund: r.refundPublicId, state: r.state }
})

const confirmTransfer = base.admin.payments.confirmTransfer.handler(async ({ input, context }) => {
  const { ctx, methodOf } = await adminCtx(context)
  const r = await confirmBankTransfer(ctx, {
    reservationPublicId: input.reservation,
    methodOf,
  })
  return { order: r.orderPublicId, number: r.number, created: r.created }
})

/** Admin payments router: same shape as `contract.admin.payments`. */
export const paymentsRouter = { capture, refund, confirmTransfer }
