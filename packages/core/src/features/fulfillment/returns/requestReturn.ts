import { returns } from "@openmers/db"
import { sql } from "drizzle-orm"
import { resolvePolicy } from "../../../config/legal-policy"
import { affected, guardedInsertStatement, sqlStatement } from "../../../platform"
import { auditStatement } from "../../audit"
import { auditActorOf } from "../../customers/account/auditActor"
import { newPublicId } from "../../ids"
import { enqueueStatement } from "../../outbox"
import { parseStoredLines } from "./loadReturn"
import { type NoticeChannel, type ReturnCtx, ReturnError, type ReturnKind } from "./types"
import { computeWindow, type WithdrawalLineFacts } from "./withdrawal/computeWindow"

export type ReturnLineInput = { orderLinePublicId: string; quantity: number }

export type RequestReturnInput = {
  orderPublicId: string
  /** Shop request: the order must belong to this customer. */
  customerId?: number
  lines: ReturnLineInput[]
  kind: ReturnKind
  reason?: string
  noticeChannel?: NoticeChannel
}

export type RequestReturnResult = { publicId: string }

type LineRow = {
  id: number
  public_id: string
  location_id: number | null
  quantity: number
  stock_units: number
  fulfillment_type: string
  customizes_goods: number
  delivered: number
  exempt_kind: string | null
  digital_used: number
}

/**
 * Opens a return (10-kargo §3). Quantities are bounded by the delivered fulfillment lines minus
 * earlier non-rejected returns; a `withdrawal` also runs the legal window. One `atomic()`:
 * `returns` row + audit + `return.requested` event.
 */
export async function requestReturn(
  ctx: ReturnCtx,
  input: RequestReturnInput,
): Promise<RequestReturnResult> {
  const customerFilter =
    input.customerId === undefined ? sql`` : sql` AND "customer_id" = ${input.customerId}`
  const [orderRows = [], lineRows = [], returnRows = []] = await ctx.platform.batch([
    sqlStatement(sql`SELECT "id", "state",
        (SELECT max(f."delivered_at") FROM "fulfillments" f
          WHERE f."order_id" = "orders"."id" AND f."state" = 'delivered') AS "delivered_at"
      FROM "orders" WHERE "public_id" = ${input.orderPublicId}
        AND "channel_id" = ${ctx.channelId}${customerFilter}`),
    sqlStatement(sql`SELECT l."id", l."public_id", l."location_id", l."quantity", l."stock_units",
        l."fulfillment_type", l."customizes_goods",
        coalesce((SELECT sum(fl."quantity") FROM "fulfillment_lines" fl
          JOIN "fulfillments" f ON f."id" = fl."fulfillment_id"
          WHERE fl."order_line_id" = l."id" AND f."state" = 'delivered'), 0) AS "delivered",
        coalesce(v."withdrawal_exempt_kind", p."withdrawal_exempt_kind") AS "exempt_kind",
        (SELECT count(*) FROM "digital_entitlements" de
          WHERE de."order_line_id" = l."id" AND de."downloads" > 0) AS "digital_used"
      FROM "order_lines" l
      JOIN "product_variants" v ON v."id" = l."variant_id"
      JOIN "products" p ON p."id" = v."product_id"
      WHERE l."order_id" = (SELECT "id" FROM "orders" WHERE "public_id" = ${input.orderPublicId}
        AND "channel_id" = ${ctx.channelId})`),
    sqlStatement(sql`SELECT r."lines" FROM "returns" r
      WHERE r."order_id" = (SELECT "id" FROM "orders" WHERE "public_id" = ${input.orderPublicId}
        AND "channel_id" = ${ctx.channelId}) AND r."state" <> 'rejected'`),
  ])
  const order = orderRows[0]
  if (!order) throw new ReturnError("NOT_FOUND", "order not found")
  if (String(order.state) === "cancelled") {
    throw new ReturnError("INVALID_INPUT", "order is cancelled")
  }
  const byPublic = new Map<string, LineRow>()
  const byId = new Map<number, LineRow>()
  for (const row of lineRows as LineRow[]) {
    byPublic.set(String(row.public_id), row)
    byId.set(Number(row.id), row)
  }
  const requested = aggregate(input.lines, byPublic)
  const already = new Map<number, number>()
  for (const row of returnRows) {
    for (const line of parseStoredLines(row.lines)) {
      already.set(line.orderLineId, (already.get(line.orderLineId) ?? 0) + line.quantity)
    }
  }
  for (const [orderLineId, quantity] of requested) {
    const delivered = Number(byId.get(orderLineId)?.delivered ?? 0)
    if (quantity > delivered - (already.get(orderLineId) ?? 0)) {
      throw new ReturnError("INVALID_INPUT", "quantity exceeds the delivered amount")
    }
  }
  if (input.kind === "withdrawal") {
    await assertWithdrawal(ctx, order.delivered_at, requested, byId)
  }

  const publicId = newPublicId("ret_")
  const orderId = Number(order.id)
  const lines = [...requested].map(([orderLineId, quantity]) => {
    const line = byId.get(orderLineId)
    const restockable =
      String(line?.fulfillment_type) === "physical" && Number(line?.customizes_goods) === 0
    return { order_line_id: orderLineId, quantity, restockable }
  })
  const guard = sql`EXISTS (SELECT 1 FROM "orders" WHERE "id" = ${orderId}
    AND "channel_id" = ${ctx.channelId} AND "state" <> 'cancelled')`
  const won = sql`EXISTS (SELECT 1 FROM "returns" WHERE "public_id" = ${publicId})`
  const stmts = [
    guardedInsertStatement(
      returns,
      {
        publicId,
        orderId,
        lines,
        reason: input.reason,
        state: "requested",
        kind: input.kind,
        noticeChannel: input.noticeChannel,
        noticeAt: ctx.now,
        createdAt: ctx.now,
        updatedAt: ctx.now,
      },
      guard,
    ),
    auditStatement(
      ctx.platform.db,
      {
        actor: auditActorOf(ctx.actor),
        action: "orders:write",
        entityType: "return",
        entityPublicId: publicId,
        channelId: ctx.channelId,
        after: { order: input.orderPublicId, state: "requested", kind: input.kind, lines },
        requestId: ctx.requestId,
      },
      ctx.now,
      won,
    ),
    enqueueStatement(
      ctx.platform.db,
      {
        kind: "event",
        event: "return.requested",
        payload: { return: publicId, order: input.orderPublicId },
      },
      ctx.now,
      won,
    ),
  ]
  const result = await ctx.platform.atomic(stmts)
  if (!affected(result, 0)) throw new ReturnError("CONFLICT", "order state changed")
  return { publicId }
}

/** Sums duplicate inputs and rejects unknown lines / non-positive quantities. */
function aggregate(input: ReturnLineInput[], byPublic: Map<string, LineRow>): Map<number, number> {
  const sums = new Map<number, number>()
  for (const item of input) {
    const line = byPublic.get(item.orderLinePublicId)
    if (!line) throw new ReturnError("INVALID_INPUT", "line does not belong to the order")
    if (!Number.isSafeInteger(item.quantity) || item.quantity < 1) {
      throw new ReturnError("INVALID_INPUT", "quantity must be a positive integer")
    }
    const id = Number(line.id)
    sums.set(id, (sums.get(id) ?? 0) + item.quantity)
  }
  if (sums.size === 0) throw new ReturnError("INVALID_INPUT", "no lines")
  return sums
}

/** Withdrawal: window open and every requested line selectable under the resolved policy. */
async function assertWithdrawal(
  ctx: ReturnCtx,
  deliveredAt: unknown,
  requested: Map<number, number>,
  byId: Map<number, LineRow>,
): Promise<void> {
  const policy = await resolvePolicy(ctx.platform.db, ctx.channelId)
  const facts: WithdrawalLineFacts[] = [...byId.values()].map((row) => ({
    orderLineId: Number(row.id),
    quantity: Number(row.quantity),
    withdrawalExempt:
      row.exempt_kind !== null && row.exempt_kind !== undefined && String(row.exempt_kind) !== "",
    customized: Number(row.customizes_goods) === 1,
    digitalEntitlementUsed: Number(row.digital_used) > 0,
  }))
  const window = computeWindow({
    policy,
    deliveredAt: deliveredAt == null ? null : Number(deliveredAt),
    now: ctx.now,
    lines: facts,
  })
  if (!window.open) throw new ReturnError("WINDOW_CLOSED", "withdrawal window is closed")
  const selectable = new Set(window.selectableLines.map((line) => line.orderLineId))
  for (const orderLineId of requested.keys()) {
    if (!selectable.has(orderLineId)) {
      throw new ReturnError("INVALID_INPUT", "line is not eligible for withdrawal")
    }
  }
}
