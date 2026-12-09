import { sql } from "drizzle-orm"
import type { JobContext, JobHandler } from "../../../jobs/types"
import { type Platform, sqlStatement } from "../../../platform"
import type { PaymentMethod, PaymentRegistry } from "../registry/paymentMethods"
import { PaymentError } from "../types"
import { createRefund } from "./createRefund"
import { auditReturnRefund } from "./returnRefundAudit"

type Line = { orderLineId: number; quantity: number }

/** `returns.lines` stores internal line ids as `order_line_id`; tolerate a parsed array too. */
function storedLines(value: unknown): Line[] {
  const raw = typeof value === "string" ? JSON.parse(value) : value
  if (!Array.isArray(raw)) return []
  return raw.flatMap((entry) => {
    const orderLineId = Number((entry as { order_line_id?: unknown }).order_line_id)
    const quantity = Number((entry as { quantity?: unknown }).quantity)
    return Number.isSafeInteger(orderLineId) && Number.isSafeInteger(quantity)
      ? [{ orderLineId, quantity }]
      : []
  })
}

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

type RefundPayment = {
  publicId: string
  methodId: number
  /** What the payment can still refund after settled, external and open admin refunds. */
  remaining: number
  /** Amount already refunded for this return's key; `null` when it was never used. */
  prior: number | null
}

type RefundBase = {
  /** Remaining due after the per-line gross, shipping and this return's earlier refunds. */
  due: number
  payments: RefundPayment[]
}

type RefundStep = { paymentPublicId: string; methodId: number; amount: number }

type Coverage = {
  /** Due still owed once refund-capable payments take their share (manual remainder). */
  due: number
  refunds: RefundStep[]
  manual: ManualRefundDue | null
}

export type ManualRefundDue = { paymentPublicId: string; amount: number }

type MethodLookup = (methodId: number) => Pick<PaymentMethod, "handler"> | undefined

/**
 * Shared money rule for a return: per-line gross (`unit_price_gross`, after line and allocated
 * order discounts), plus the order's `shipping_total` for a withdrawal that completes the order,
 * minus refunds already recorded under `return:<ret>:<payment>`. `shipping` is decided by the
 * caller (the job trusts its payload; the read recomputes it from the received returns).
 */
async function loadRefundBase(
  platform: Pick<Platform, "batch">,
  input: {
    orderPublicId: string
    returnPublicId: string
    lines: readonly Line[]
    shipping: boolean
  },
): Promise<RefundBase> {
  const prefix = `return:${input.returnPublicId}:`
  const [orderLines = [], payments = [], orders = []] = await platform.batch([
    sqlStatement(sql`SELECT l."id", l."unit_price_gross" FROM "order_lines" l
      JOIN "orders" o ON o."id" = l."order_id" WHERE o."public_id" = ${input.orderPublicId}`),
    // remaining mirrors createRefund's cap (open admin refunds count as taken)
    sqlStatement(sql`SELECT p."public_id", p."payment_method_id",
        p."amount" - p."refunded_amount" - p."external_refunded_amount"
          - coalesce((SELECT sum(r."amount") FROM "refunds" r WHERE r."payment_id" = p."id"
            AND r."source" = 'admin' AND r."state" IN ('pending', 'unknown')), 0) AS "remaining",
        (SELECT CASE WHEN r."state" = 'failed' THEN 0 ELSE r."amount" END FROM "refunds" r
          WHERE r."idempotency_key" = ${prefix} || p."public_id") AS "prior"
      FROM "payments" p JOIN "orders" o ON o."id" = p."order_id"
      WHERE o."public_id" = ${input.orderPublicId} AND p."state" = 'settled' ORDER BY p."id"`),
    sqlStatement(
      sql`SELECT "shipping_total" FROM "orders" WHERE "public_id" = ${input.orderPublicId}`,
    ),
  ])
  const gross = new Map(orderLines.map((l) => [Number(l.id), Number(l.unit_price_gross)]))
  let due = input.shipping ? Number(orders[0]?.shipping_total ?? 0) : 0
  for (const line of input.lines) {
    const unit = gross.get(line.orderLineId)
    if (unit === undefined) throw new PaymentError("NOT_FOUND", "return line not in order")
    due += unit * line.quantity
  }
  const rows = payments.map((p) => ({
    publicId: String(p.public_id),
    methodId: Number(p.payment_method_id),
    remaining: Number(p.remaining),
    prior: p.prior == null ? null : Number(p.prior),
  }))
  for (const p of rows) if (p.prior != null) due -= p.prior
  return { due, payments: rows }
}

/**
 * Splits the due between the refund-capable settled payments the job takes (in payment order,
 * skipping any that already refunded under this key) and the first manual payment that can still
 * take the rest. A failed refund frees its share again.
 */
function planCoverage(base: RefundBase, canRefund: (methodId: number) => boolean): Coverage {
  let due = base.due
  const refunds: RefundStep[] = []
  for (const p of base.payments) {
    if (due <= 0) break
    if (p.prior != null) continue
    const amount = Math.min(due, p.remaining)
    if (amount <= 0 || !canRefund(p.methodId)) continue
    refunds.push({ paymentPublicId: p.publicId, methodId: p.methodId, amount })
    due -= amount
  }
  let manual: ManualRefundDue | null = null
  if (due > 0) {
    for (const p of base.payments) {
      if (p.prior != null || canRefund(p.methodId) || p.remaining <= 0) continue
      manual = { paymentPublicId: p.publicId, amount: Math.min(due, p.remaining) }
      break
    }
  }
  return { due, refunds, manual }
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
    const base = await loadRefundBase(ctx.platform, {
      orderPublicId: order,
      returnPublicId: ret,
      lines,
      shipping,
    })
    if (base.due <= 0) return
    const [channelRows = []] = await ctx.platform.batch([
      sqlStatement(sql`SELECT "channel_id" FROM "orders" WHERE "public_id" = ${order}`),
    ])
    const channelId = channelRows[0] ? Number(channelRows[0].channel_id) : null
    const registry = await methods(ctx)
    const all = registry.all()
    const methodOf = (id: number) => all.find((m) => m.id === id)
    const plan = planCoverage(base, (id) => Boolean(methodOf(id)?.handler.refund))
    for (const step of plan.refunds) {
      const method = methodOf(step.methodId)
      if (!method?.handler.refund) continue
      const outcome = await createRefund(ctx, {
        paymentPublicId: step.paymentPublicId,
        amount: step.amount,
        idempotencyKey: `return:${ret}:${step.paymentPublicId}`,
        reason: "return received",
        handler: method.handler,
        args: method.args,
      })
      await auditReturnRefund(ctx, { channelId, order, ret, step, outcome })
    }
  }
}

/**
 * What an admin still has to pay back by hand for a received return: the first settled payment
 * whose method cannot refund through the provider, capped by its remaining amount. `null` when
 * the return is not received, nothing is owed, or a refund-capable payment covers it.
 */
export async function manualRefundDue(
  platform: Pick<Platform, "batch">,
  input: {
    returnPublicId: string
    methodOf: MethodLookup
  },
): Promise<ManualRefundDue | null> {
  const [retRows = [], received = [], orderLines = []] = await platform.batch([
    sqlStatement(sql`SELECT r."id", r."state", r."kind", r."lines", r."updated_at",
        o."public_id" AS "order_public_id"
      FROM "returns" r JOIN "orders" o ON o."id" = r."order_id"
      WHERE r."public_id" = ${input.returnPublicId}`),
    sqlStatement(sql`SELECT r."id", r."lines", r."updated_at" FROM "returns" r
      JOIN "returns" cur ON cur."order_id" = r."order_id"
      WHERE cur."public_id" = ${input.returnPublicId} AND r."state" = 'received'`),
    sqlStatement(sql`SELECT l."id", l."quantity" FROM "order_lines" l
      JOIN "returns" r ON r."order_id" = l."order_id"
      WHERE r."public_id" = ${input.returnPublicId}`),
  ])
  const ret = retRows[0]
  if (!ret || String(ret.state) !== "received") return null

  const ordered = new Map(orderLines.map((l) => [Number(l.id), Number(l.quantity)]))
  const returned = new Map<number, number>()
  let last: { id: number; updatedAt: number } | null = null
  for (const row of received) {
    for (const line of storedLines(row.lines)) {
      returned.set(line.orderLineId, (returned.get(line.orderLineId) ?? 0) + line.quantity)
    }
    const candidate = { id: Number(row.id), updatedAt: Number(row.updated_at) }
    if (
      !last ||
      candidate.updatedAt > last.updatedAt ||
      (candidate.updatedAt === last.updatedAt && candidate.id > last.id)
    ) {
      last = candidate
    }
  }
  const coversAll = [...ordered].every(([id, quantity]) => (returned.get(id) ?? 0) >= quantity)
  const isLast = last?.id === Number(ret.id)
  // shipping goes back once, on the withdrawal that completes the order
  const shipping = String(ret.kind) === "withdrawal" && coversAll && isLast

  const base = await loadRefundBase(platform, {
    orderPublicId: String(ret.order_public_id),
    returnPublicId: input.returnPublicId,
    lines: storedLines(ret.lines),
    shipping,
  })
  if (base.due <= 0) return null
  const plan = planCoverage(base, (id) => Boolean(input.methodOf(id)?.handler.refund))
  return plan.manual
}
