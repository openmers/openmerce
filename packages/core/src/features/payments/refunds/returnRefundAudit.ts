import type { JobContext } from "../../../jobs/types"
import { auditStatement } from "../../audit"
import type { RefundOutcome } from "./createRefund"

/** System audit row for a refund started by the return-received job (one row per attempt outcome). */
export async function auditReturnRefund(
  ctx: JobContext,
  input: {
    channelId: number | null
    order: string
    ret: string
    step: { paymentPublicId: string; amount: number }
    outcome: RefundOutcome
  },
): Promise<void> {
  await ctx.platform.atomic([
    auditStatement(
      ctx.platform.db,
      {
        actor: { type: "system" },
        action: "payments:refund",
        entityType: "payment",
        entityPublicId: input.step.paymentPublicId,
        channelId: input.channelId ?? undefined,
        after: {
          order: input.order,
          return: input.ret,
          refund: input.outcome.refundPublicId,
          state: input.outcome.state,
          amount: input.step.amount,
        },
      },
      ctx.now,
    ),
  ])
}
