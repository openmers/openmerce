import { type SQL, sql } from "drizzle-orm"
import { type AtomicStatement, affected, sqlStatement } from "../../../platform"
import { auditStatement } from "../../audit"
import { auditActorOf } from "../../customers/account/auditActor"
import type { ReturnRow } from "./loadReturn"
import { canReturnTransition } from "./transitions"
import { type ReturnCtx, ReturnError } from "./types"

export type ReturnStateInput = {
  ret: ReturnRow
  to: "approved" | "received" | "rejected"
  /** Mark the return shipment as expected when the return is approved. */
  expectShipment?: boolean
  /** Stored with a rejection; null clears any earlier value. */
  rejectionReason?: string | null
  /** Statements that must see the pre-state (restock, refund event); bound to `won`. */
  extra?: (won: SQL) => AtomicStatement[]
}

/**
 * One guarded state move: optional side statements and the audit row come first, the
 * `UPDATE ... WHERE state = from` last, so a lost race writes nothing and is a `CONFLICT`.
 */
export async function applyReturnState(ctx: ReturnCtx, input: ReturnStateInput): Promise<void> {
  const { ret } = input
  if (!canReturnTransition(ret.state, input.to)) {
    throw new ReturnError("CONFLICT", `${ret.state} -> ${input.to} is not allowed`)
  }
  const won = sql`EXISTS (SELECT 1 FROM "returns" WHERE "public_id" = ${ret.publicId}
    AND "state" = ${ret.state})`
  const shipment = input.expectShipment ? sql`, "shipment_status" = 'awaiting'` : sql``
  const rejection =
    input.to === "rejected" ? sql`, "rejection_reason" = ${input.rejectionReason ?? null}` : sql``
  const stmts: AtomicStatement[] = [
    ...(input.extra?.(won) ?? []),
    auditStatement(
      ctx.platform.db,
      {
        actor: auditActorOf(ctx.actor),
        action: "orders:write",
        entityType: "return",
        entityPublicId: ret.publicId,
        channelId: ctx.channelId,
        after: { order: ret.orderPublicId, from: ret.state, to: input.to },
        requestId: ctx.requestId,
      },
      ctx.now,
      won,
    ),
    sqlStatement(sql`UPDATE "returns" SET "state" = ${input.to}${shipment}${rejection},
      "updated_at" = ${ctx.now}
      WHERE "public_id" = ${ret.publicId} AND "state" = ${ret.state}`),
  ]
  const result = await ctx.platform.atomic(stmts)
  if (!affected(result, stmts.length - 1)) {
    throw new ReturnError("CONFLICT", "return state changed")
  }
}
