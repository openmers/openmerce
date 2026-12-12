import { type SQL, sql } from "drizzle-orm"
import { affected, type Platform, sqlStatement } from "../../../platform"
import type { HandlerArgs, PaymentHandler } from "../port/paymentHandler"
import { loadPayment, openAdminRefunds, type RefundCtx, refundExists, refundTail } from "./ledger"

export type UnknownRefund = {
  publicId: string
  paymentPublicId: string
  methodId: number
  amount: number
}

/** Admin refunds whose provider call timed out (`refunds_unknown_idx`), oldest first. */
export async function listUnknownRefunds(
  p: Pick<Platform, "batch">,
  limit = 50,
): Promise<UnknownRefund[]> {
  const [rows = []] = await p.batch([
    sqlStatement(sql`SELECT r."public_id", p."public_id" AS "payment_public_id",
        p."payment_method_id", r."amount"
      FROM "refunds" r JOIN "payments" p ON p."id" = r."payment_id"
      WHERE r."state" = 'unknown' ORDER BY r."id" LIMIT ${limit}`),
  ])
  return rows.map((r) => ({
    publicId: String(r.public_id),
    paymentPublicId: String(r.payment_public_id),
    methodId: Number(r.payment_method_id),
    amount: Number(r.amount),
  }))
}

export type UnknownRefundResult = "settled" | "failed" | "unresolved"

/**
 * Resolves one `unknown` admin refund (06 §5) from the provider truth (`fetchStatus` → cumulative
 * `refundSync`): total grew by at least the amount → the refund happened (same writes as the
 * success path of `createRefund`); total unchanged → it did not (`failed`); anything else stays
 * `unknown` for an admin. Never calls `refund` again. When in doubt (a webhook moved the total,
 * another open admin refund could explain it) it stays `unresolved`.
 */
export async function resolveUnknownRefund(
  ctx: RefundCtx,
  input: { refund: UnknownRefund; handler: PaymentHandler; args: HandlerArgs },
): Promise<UnknownRefundResult> {
  const { refund, handler } = input
  const pay = await loadPayment(ctx.platform, sql`p."public_id" = ${refund.paymentPublicId}`)
  if (!pay?.reference || !handler.fetchStatus) return "unresolved"
  const truth = await handler.fetchStatus({ now: ctx.now }, pay.reference, input.args)
  if (truth.kind !== "refundSync" || truth.currency !== pay.currency) return "unresolved"
  const setState = (state: string, guard: SQL) =>
    sqlStatement(sql`UPDATE "refunds" SET "state" = ${state}, "updated_at" = ${ctx.now}
      WHERE "public_id" = ${refund.publicId} AND "state" = 'unknown' AND ${guard}`)
  const totalIs = (amount: number, extra = sql`TRUE`) =>
    sql`EXISTS (SELECT 1 FROM "payments" WHERE "id" = ${pay.id} AND "refunded_amount" = ${amount}
      AND ${extra})`
  if (truth.refundedAmount === pay.providerRefunded) {
    // a provider row recorded after this refund may be this refund itself: leave it to an admin
    const noLaterSync = sql`NOT EXISTS (SELECT 1 FROM "refunds" r WHERE r."payment_id" = ${pay.id}
      AND r."source" = 'provider' AND r."id" > (SELECT "id" FROM "refunds"
        WHERE "public_id" = ${refund.publicId}))`
    const failed = setState("failed", sql`${totalIs(pay.providerRefunded)} AND ${noLaterSync}`)
    return affected(await ctx.platform.atomic([failed]), 0) ? "failed" : "unresolved"
  }
  if (truth.refundedAmount < pay.providerRefunded + refund.amount) return "unresolved"
  // Bound to the total read above (a webhook in between already counted it) and to the provider
  // total covering every open admin refund (one in flight could explain the growth instead).
  const covered = sql`"refunded_amount" + ${openAdminRefunds(sql`${pay.id}`)} <= ${truth.refundedAmount}`
  const open = sql`${refundExists(refund.publicId, "unknown")} AND ${totalIs(pay.providerRefunded, covered)}`
  // state flips first (same guard); the payment update then needs "this refund is now settled"
  const settled = sql`${refundExists(refund.publicId, "settled")}
    AND "refunded_amount" = ${pay.providerRefunded}`
  const result = await ctx.platform.atomic(
    refundTail(ctx, pay, refund.publicId, open, [
      setState("settled", totalIs(pay.providerRefunded, covered)),
      sqlStatement(sql`UPDATE "payments" SET "refunded_amount" = "refunded_amount" + ${refund.amount},
        "updated_at" = ${ctx.now} WHERE "id" = ${pay.id} AND ${settled}`),
    ]),
  )
  return affected(result, result.length - 2) ? "settled" : "unresolved"
}
