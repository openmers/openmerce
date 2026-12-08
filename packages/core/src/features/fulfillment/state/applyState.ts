import { type SQL, sql } from "drizzle-orm"
import { type AtomicStatement, affected, sqlStatement } from "../../../platform"
import { auditStatement } from "../../audit"
import { auditActorOf } from "../../customers/account/auditActor"
import { refreshFulfillmentState } from "../../orders"
import { canFulfillmentTransition } from "../transitions"
import { type FulfillmentCtx, FulfillmentError } from "../types"
import type { FulfillmentRow } from "./loadFulfillment"

export type StateInput = {
  fulfillment: FulfillmentRow
  to: "shipped" | "delivered" | "cancelled"
  /** Statements that must see the pre-state (stock restore); bound to `won`. */
  extra?: (won: SQL) => AtomicStatement[]
  /** Extra `SET` fragment (carrier, tracking, delivered_at). */
  set?: SQL
  /** Whether the cached order column changes (delivered/cancelled do). */
  refresh: boolean
}

/**
 * One guarded state move: optional side statements and audit come first, the
 * `UPDATE ... WHERE state = from` last, so concurrent calls cannot double-apply. A lost race is a
 * `CONFLICT`.
 */
export async function applyFulfillmentState(ctx: FulfillmentCtx, input: StateInput): Promise<void> {
  const { fulfillment } = input
  if (!canFulfillmentTransition(fulfillment.state, input.to)) {
    throw new FulfillmentError("CONFLICT", `${fulfillment.state} -> ${input.to} is not allowed`)
  }
  const won = sql`EXISTS (SELECT 1 FROM "fulfillments" WHERE "public_id" = ${fulfillment.publicId}
    AND "state" = ${fulfillment.state})`
  const stmts: AtomicStatement[] = [
    ...(input.extra?.(won) ?? []),
    auditStatement(
      ctx.platform.db,
      {
        actor: auditActorOf(ctx.actor),
        action: "orders:write",
        entityType: "fulfillment",
        entityPublicId: fulfillment.publicId,
        channelId: ctx.channelId,
        after: { from: fulfillment.state, to: input.to },
        requestId: ctx.requestId,
      },
      ctx.now,
      won,
    ),
    sqlStatement(sql`UPDATE "fulfillments" SET "state" = ${input.to}, "updated_at" = ${ctx.now}
      ${input.set ?? sql``} WHERE "public_id" = ${fulfillment.publicId}
      AND "state" = ${fulfillment.state}`),
    // after the flip, so the derived column sees the new state; harmless on a lost race
    ...(input.refresh ? [refreshFulfillmentState(fulfillment.orderId, ctx.now)] : []),
  ]
  const result = await ctx.platform.atomic(stmts)
  if (!affected(result, stmts.length - (input.refresh ? 2 : 1))) {
    throw new FulfillmentError("CONFLICT", "fulfillment state changed")
  }
}
