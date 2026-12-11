import { sql } from "drizzle-orm"
import { auditStatement } from "../../audit"
import { CheckoutError } from "../types"
import type { SettleCtx, SettleInput } from "./settle"
import type { SettleSnapshot } from "./snapshot"

/** Audit action of a refused event of another method than the reservation's. */
export const METHOD_MISMATCH_ACTION = "payment:method_mismatch"
const ACTION = METHOD_MISMATCH_ACTION

/**
 * Refuses a payment that does not match the reservation before any order is written. A capture
 * reported by another method than the reservation's is refused for every caller (webhook, return
 * page, reconcile, admin): a signed event of one provider must not settle another method's
 * checkout. That capture may still be real money, so it is audited once per (reservation,
 * method, reference) for a human to refund or reconcile; the webhook answers a final 409.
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
    await auditMethodMismatch(ctx, input.reservationPublicId, res.channelId, after)
    throw new CheckoutError("PAYMENT_MISMATCH", "payment method does not match the reservation")
  }
  const snap = res.snapshot
  if (pay.amount !== snap.totals.gross || pay.currency !== snap.currency) {
    throw new CheckoutError("PAYMENT_MISMATCH", "payment does not match the reservation")
  }
}

/**
 * Audits an event of another method than the reservation's, once per (reservation, method,
 * reference, event kind); `event` is unset for captures.
 */
export async function auditMethodMismatch(
  ctx: SettleCtx,
  reservationPublicId: string,
  channelId: number,
  after: { method: number; reference?: string | null; event?: string } & Record<string, unknown>,
): Promise<void> {
  const unrecorded = sql`NOT EXISTS (SELECT 1 FROM "audit_log" WHERE "action" = ${ACTION}
    AND "entity_public_id" = ${reservationPublicId}
    AND json_extract("after", '$.method') = ${after.method}
    AND json_extract("after", '$.reference') IS ${after.reference ?? null}
    AND json_extract("after", '$.event') IS ${after.event ?? null})`
  await ctx.platform.atomic([
    auditStatement(
      ctx.platform.db,
      {
        actor: { type: "system" },
        action: ACTION,
        entityType: "checkout_reservation",
        entityPublicId: reservationPublicId,
        channelId,
        after,
      },
      ctx.now,
      unrecorded,
    ),
  ])
}
