import { fulfillmentLines, fulfillments, orders } from "@openmers/db"
import { type SQL, sql } from "drizzle-orm"
import {
  type AtomicStatement,
  affected,
  guardedInsertStatement,
  sqlStatement,
} from "../../../platform"
import { auditStatement } from "../../audit"
import { allowAllScope, type CompiledScope, withScope } from "../../auth"
import { auditActorOf } from "../../customers/account/auditActor"
import { newPublicId } from "../../ids"
import { refreshFulfillmentState } from "../../orders"
import { enqueueStatement } from "../../outbox"
import { lowStockConfig, type StockLine } from "../../stock"
import { getFulfillmentHandler } from "../handlers/registry"
import { type FulfillmentCtx, FulfillmentError } from "../types"
import { commitStockStatements } from "./commitStock"

export type FulfillmentLineInput = {
  orderLinePublicId?: string
  id?: number
  quantity: number
}

export type CreateFulfillmentInput = {
  orderPublicId: string
  lines: FulfillmentLineInput[]
  /** Internal location id; defaults to the first line's snapshot location. */
  locationId?: number
  carrier?: string
  trackingNumber?: string
  /** Admin record-level policy; absent means unrestricted. */
  scope?: CompiledScope
}

export type CreateFulfillmentResult = { publicId: string }

type LineRow = {
  id: number
  public_id: string
  variant_id: number
  location_id: number | null
  quantity: number
  stock_units: number
  fulfillment_type: string
  fulfilled: number
}

const FULFILLABLE_PAYMENT = sql`('paid', 'partially_refunded')`

/**
 * Shipment creation (10-kargo §2), one `atomic()`: fulfillment + lines, committed stock
 * (`on_hand −`, `reserved −`, `sale` movements, reusing the stock statements), the cached
 * fulfillment column, the `order.fulfilled` outbox event and an audit row. Only physical lines;
 * digital entitlements are a later slice.
 */
export async function createFulfillment(
  ctx: FulfillmentCtx,
  input: CreateFulfillmentInput,
): Promise<CreateFulfillmentResult> {
  const where = withScope(input.scope ?? allowAllScope(), {
    table: orders,
    where: sql`"orders"."public_id" = ${input.orderPublicId} AND "orders"."channel_id" = ${ctx.channelId}`,
  }).where
  const [orderRows = [], lineRows = []] = await ctx.platform.batch([
    sqlStatement(sql`SELECT "orders"."id", "orders"."state", "orders"."payment_status",
        "orders"."reservation_id" FROM "orders" WHERE ${where ?? sql`1 = 1`}`),
    sqlStatement(sql`SELECT l."id", l."public_id", l."variant_id", l."location_id", l."quantity",
        l."stock_units", l."fulfillment_type",
        coalesce((SELECT sum(fl."quantity") FROM "fulfillment_lines" fl
          JOIN "fulfillments" f ON f."id" = fl."fulfillment_id"
          WHERE fl."order_line_id" = l."id" AND f."state" <> 'cancelled'), 0) AS "fulfilled"
      FROM "order_lines" l JOIN "orders" ON "orders"."id" = l."order_id"
      WHERE ${where ?? sql`1 = 1`} ORDER BY l."id"`),
  ])
  const order = orderRows[0]
  if (!order) throw new FulfillmentError("NOT_FOUND", "order not found")
  if (
    order.state === "cancelled" ||
    !["paid", "partially_refunded"].includes(String(order.payment_status))
  ) {
    throw new FulfillmentError("NOT_FULFILLABLE", "order is not paid or is cancelled")
  }
  const byId = new Map<number, LineRow>()
  for (const row of lineRows as LineRow[]) byId.set(Number(row.id), { ...row, id: Number(row.id) })
  const requested = aggregate(input.lines, byId)
  const allocation = stockLines(requested, byId)

  const publicId = newPublicId("ful_")
  const orderId = Number(order.id)
  const first = requested[0]
  const locationId = input.locationId ?? (first ? (byId.get(first.id)?.location_id ?? null) : null)
  const orderGuard = sql`EXISTS (SELECT 1 FROM "orders" WHERE "id" = ${orderId}
    AND "state" <> 'cancelled' AND "payment_status" IN ${FULFILLABLE_PAYMENT})`
  const won = sql`EXISTS (SELECT 1 FROM "fulfillments" WHERE "public_id" = ${publicId})`
  const stmts: AtomicStatement[] = [
    guardedInsertStatement(
      fulfillments,
      {
        publicId,
        orderId,
        locationId,
        kind: "physical",
        state: "pending",
        handlerCode: "manual",
        carrier: input.carrier,
        trackingNumber: input.trackingNumber,
        createdAt: ctx.now,
        updatedAt: ctx.now,
      },
      orderGuard,
    ),
    ...requested.map((line) =>
      guardedInsertStatement(
        fulfillmentLines,
        {
          fulfillmentId: sql`(SELECT "id" FROM "fulfillments" WHERE "public_id" = ${publicId})`,
          orderLineId: line.id,
          quantity: line.quantity,
        },
        lineGuard(won, line.id, line.quantity),
      ),
    ),
    ...commitStockStatements(allocation, publicId, ctx.now, won, {
      ...lowStockConfig(ctx.platform.db, ctx.channelId, ctx.now),
    }),
    refreshFulfillmentState(orderId, ctx.now, won),
    enqueueStatement(
      ctx.platform.db,
      {
        kind: "event",
        event: "order.fulfilled",
        payload: { order: input.orderPublicId, fulfillment: publicId },
      },
      ctx.now,
      won,
    ),
    auditStatement(
      ctx.platform.db,
      {
        actor: auditActorOf(ctx.actor),
        action: "orders:write",
        entityType: "fulfillment",
        entityPublicId: publicId,
        channelId: ctx.channelId,
        after: { order: input.orderPublicId, state: "pending", lines: requested },
        requestId: ctx.requestId,
      },
      ctx.now,
      won,
    ),
  ]
  const result = await ctx.platform.atomic(stmts)
  if (!affected(result, 0)) throw new FulfillmentError("CONFLICT", "order state changed")
  await getFulfillmentHandler("manual")?.prepare?.({ fulfillmentPublicId: publicId, now: ctx.now })
  return { publicId }
}

/** One insert per order line; duplicate inputs are summed, then bounded by the remaining quantity. */
function aggregate(input: FulfillmentLineInput[], byId: Map<number, LineRow>) {
  const sums = new Map<number, number>()
  for (const item of input) {
    const line = item.orderLinePublicId
      ? [...byId.values()].find((l) => l.public_id === item.orderLinePublicId)
      : byId.get(Number(item.id))
    if (!line) throw new FulfillmentError("INVALID_INPUT", "line does not belong to the order")
    if (line.fulfillment_type !== "physical") {
      throw new FulfillmentError("INVALID_INPUT", "digital line cannot be shipped here")
    }
    if (!Number.isSafeInteger(item.quantity) || item.quantity < 1) {
      throw new FulfillmentError("INVALID_INPUT", "quantity must be a positive integer")
    }
    const next = (sums.get(line.id) ?? 0) + item.quantity
    if (next > line.quantity - Number(line.fulfilled)) {
      throw new FulfillmentError("INVALID_INPUT", "quantity exceeds the remaining amount")
    }
    sums.set(line.id, next)
  }
  if (sums.size === 0) throw new FulfillmentError("INVALID_INPUT", "no lines")
  return [...sums].map(([id, quantity]) => ({ id, quantity }))
}

/** Stock units per line (`quantity × unit_factor`, exact because `stock_units = ordered × factor`). */
function stockLines(
  requested: { id: number; quantity: number }[],
  byId: Map<number, LineRow>,
): StockLine[] {
  const out: StockLine[] = []
  for (const line of requested) {
    const row = byId.get(line.id)
    if (!row || row.location_id == null) continue
    const units = Math.round((line.quantity * row.stock_units) / row.quantity)
    if (units > 0) {
      out.push({ variantId: row.variant_id, locationId: Number(row.location_id), quantity: units })
    }
  }
  return out
}

/** The line insert is bound to the new fulfillment and to the remaining ordered quantity. */
function lineGuard(won: SQL, orderLineId: number, quantity: number): SQL {
  return sql`${won} AND ${quantity} <= (SELECT l."quantity" - coalesce((SELECT sum(fl."quantity")
    FROM "fulfillment_lines" fl JOIN "fulfillments" f ON f."id" = fl."fulfillment_id"
    WHERE fl."order_line_id" = l."id" AND f."state" <> 'cancelled'), 0)
    FROM "order_lines" l WHERE l."id" = ${orderLineId})`
}
