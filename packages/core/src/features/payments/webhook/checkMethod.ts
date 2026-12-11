import { sql } from "drizzle-orm"
import { sqlStatement } from "../../../platform"
// direct file import: checkout's index re-exports the reconcile job, which imports this file
import { auditMethodMismatch } from "../../checkout/settle/checkPayment"
import type { RefundCtx } from "../refunds/ledger"
import { PaymentError } from "../types"

/**
 * Refuses a release or pending event of another method than the reservation's, before any state
 * changes: a signed "failed" event of one provider must not release another method's checkout.
 * The mismatch is audited once and answered with a final 409: retrying cannot make it match. An
 * unknown reservation passes through so the caller keeps its own not-found behavior.
 */
export async function checkEventMethod(
  ctx: RefundCtx,
  methodId: number,
  event: { kind: "release" | "pending"; reservationPublicId: string; reference?: string },
): Promise<void> {
  const [rows = []] = await ctx.platform.batch([
    sqlStatement(sql`SELECT "payment_method_id", "channel_id" FROM "checkout_reservations"
      WHERE "public_id" = ${event.reservationPublicId}`),
  ])
  const row = rows[0]
  if (!row || Number(row.payment_method_id) === methodId) return
  await auditMethodMismatch(ctx, event.reservationPublicId, Number(row.channel_id), {
    method: methodId,
    reservationMethod: Number(row.payment_method_id),
    reference: event.reference ?? null,
    event: event.kind,
  })
  throw new PaymentError("AMOUNT_MISMATCH", "event method differs from the reservation's")
}
