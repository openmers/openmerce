import { sql } from "drizzle-orm"
import type { JobContext, JobHandler } from "../../../jobs/types"
import { sqlStatement } from "../../../platform"
import type { PaymentRegistry } from "../registry/paymentMethods"
import { PaymentError } from "../types"
import { createRefund } from "./createRefund"

type Line = { orderLineId: number; quantity: number }

type Parsed = { ret: string; order: string; lines: Line[]; shipping: boolean }

function parse(payload: Record<string, unknown>): Parsed {
  const { return: ret, order, lines, kind, completesOrder } = payload
  const valid =
    typeof ret === "string" &&
    typeof order === "string" &&
    Array.isArray(lines) &&
    lines.every(
      (l) =>
        Number.isSafeInteger(l?.orderLineId) && Number.isSafeInteger(l?.quantity) && l.quantity > 0,
    )
  if (!valid) throw new PaymentError("INVALID_INPUT", "invalid return refund payload")
  // older payloads lack kind/completesOrder: no shipping
  const shipping = kind === "withdrawal" && completesOrder === true
  return { ret, order, lines: lines as Line[], shipping }
}

/**
 * `return.refund_requested` consumer: refunds the gross paid for the returned quantities
 * (`unit_price_gross` is the per-unit line gross after line and allocated order discounts) from
 * the order's settled payments. A withdrawal that completes the order also refunds the order's
 * `shipping_total` (gross), as distance-selling law refunds the delivery cost; only the
 * completing return carries that flag, so shipping goes back once per order. Keyed `return:<ret>:<payment>`, so a
 * redelivery finds the earlier refund (createRefund returns it) and only an unrefunded rest is
 * started; a `failed` refund frees its share for another payment, never for a second attempt on
 * the same one. Payments without a provider refund are left to the admin (manual refund).
 */
export function createReturnRefundHandler(
  methods: (ctx: JobContext) => Promise<Pick<PaymentRegistry, "all">>,
): JobHandler {
  return async (job, ctx) => {
    const { ret, order, lines, shipping } = parse(job.payload)
    const prefix = `return:${ret}:`
    const [orderLines = [], payments = [], orders = []] = await ctx.platform.batch([
      sqlStatement(sql`SELECT l."id", l."unit_price_gross" FROM "order_lines" l
        JOIN "orders" o ON o."id" = l."order_id" WHERE o."public_id" = ${order}`),
      // remaining mirrors createRefund's cap (open admin refunds count as taken)
      sqlStatement(sql`SELECT p."public_id", p."payment_method_id",
          p."amount" - p."refunded_amount" - p."external_refunded_amount"
            - coalesce((SELECT sum(r."amount") FROM "refunds" r WHERE r."payment_id" = p."id"
              AND r."source" = 'admin' AND r."state" IN ('pending', 'unknown')), 0) AS "remaining",
          (SELECT CASE WHEN r."state" = 'failed' THEN 0 ELSE r."amount" END FROM "refunds" r
            WHERE r."idempotency_key" = ${prefix} || p."public_id") AS "prior"
        FROM "payments" p JOIN "orders" o ON o."id" = p."order_id"
        WHERE o."public_id" = ${order} AND p."state" = 'settled' ORDER BY p."id"`),
      sqlStatement(sql`SELECT "shipping_total" FROM "orders" WHERE "public_id" = ${order}`),
    ])
    const gross = new Map(orderLines.map((l) => [Number(l.id), Number(l.unit_price_gross)]))
    let due = shipping ? Number(orders[0]?.shipping_total ?? 0) : 0
    for (const line of lines) {
      const unit = gross.get(line.orderLineId)
      if (unit === undefined) throw new PaymentError("NOT_FOUND", "return line not in order")
      due += unit * line.quantity
    }
    for (const p of payments) if (p.prior != null) due -= Number(p.prior)
    if (due <= 0) return
    const registry = await methods(ctx)
    for (const p of payments) {
      if (due <= 0) break
      if (p.prior != null) continue
      const amount = Math.min(due, Number(p.remaining))
      const method = registry.all().find((m) => m.id === Number(p.payment_method_id))
      if (amount <= 0 || !method?.handler.refund) continue
      await createRefund(ctx, {
        paymentPublicId: String(p.public_id),
        amount,
        idempotencyKey: `${prefix}${String(p.public_id)}`,
        reason: "return received",
        handler: method.handler,
        args: method.args,
      })
      due -= amount
    }
  }
}
