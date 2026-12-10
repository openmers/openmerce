import { sql } from "drizzle-orm"
import { auditStatement } from "../../audit"
import { CheckoutError } from "../types"
import type { SettleCtx, SettleInput } from "./settle"
import type { SettleSnapshot } from "./snapshot"

const ACTION = "payment:method_mismatch"

/**
 * Refuses a payment that does not match the reservation before any order is written. A capture
 * reported by another method than the reservation's is refused for every caller (webhook, return
 * page, reconcile, admin): a signed event of one provider must not settle another method's
 * checkout. That capture may still be real money, so it is audited once per (reservation,
 * method, reference) for a human to refund or reconcile; the error makes the provider retry.
 */
export async function checkPayment(
  ctx: SettleCtx,
  res: { methodId: number; channelId: number; snapshot: SettleSnapshot },
  input: SettleInput,
): Promise<void> {
  const pay = input.payment
  if (!pay) return
  // an omitted methodId means the reservation's own method (manual confirm, seed)
  if (pay.methodId !== undefined && pay.methodId !== res.methodId) {
    const after = {
      method: pay.methodId,
      reservationMethod: res.methodId,
      reference: pay.reference,
      amount: pay.amount,
      currency: pay.currency,
      state: pay.state,
    }
    const unrecorded = sql`NOT EXISTS (SELECT 1 FROM "audit_log" WHERE "action" = ${ACTION}
      AND "entity_public_id" = ${input.reservationPublicId}
      AND json_extract("after", '$.method') = ${pay.methodId}
      AND json_extract("after", '$.reference') IS ${pay.reference})`
    await ctx.platform.atomic([
      auditStatement(
        ctx.platform.db,
        {
          actor: { type: "system" },
          action: ACTION,
          entityType: "checkout_reservation",
          entityPublicId: input.reservationPublicId,
          channelId: res.channelId,
          after,
        },
        ctx.now,
        unrecorded,
      ),
    ])
    throw new CheckoutError("PAYMENT_MISMATCH", "payment method does not match the reservation")
  }
  const snap = res.snapshot
  if (pay.amount !== snap.totals.gross || pay.currency !== snap.currency) {
    throw new CheckoutError("PAYMENT_MISMATCH", "payment does not match the reservation")
  }
}
