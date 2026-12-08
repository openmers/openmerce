import { sql } from "drizzle-orm"
import { affected, sqlStatement } from "../../../platform"
import { auditStatement } from "../../audit"
import { auditActorOf } from "../../customers/account/auditActor"
import { loadReturn } from "./loadReturn"
import { type ReturnCtx, ReturnError, type ReturnShipmentStatus } from "./types"

const RANK: Record<ReturnShipmentStatus, number> = { awaiting: 0, shipped: 1, delivered: 2 }

export type SetReturnShipmentInput = {
  returnPublicId: string
  /** Barcode / return code from the carrier, kept in `returns.return_code`. */
  returnCode?: string
  carrier?: string
  trackingNumber?: string
  status: ReturnShipmentStatus
}

/**
 * Records the return shipment an admin fills in by hand. Only an approved return carries one, and
 * its status moves forward (awaiting → shipped → delivered); a null status is set to awaiting first.
 * Re-sending the current status only refreshes the carrier data. The seller bears the cost.
 */
export async function setReturnShipment(
  ctx: ReturnCtx,
  input: SetReturnShipmentInput,
): Promise<void> {
  const ret = await loadReturn(ctx, input.returnPublicId)
  if (ret.state !== "approved") {
    throw new ReturnError("CONFLICT", `${ret.state} -> shipment is not allowed`)
  }
  if (ret.shipmentStatus === null) {
    if (input.status !== "awaiting") {
      throw new ReturnError("CONFLICT", "set the return shipment to awaiting first")
    }
  } else if (RANK[input.status] < RANK[ret.shipmentStatus]) {
    throw new ReturnError("CONFLICT", `${ret.shipmentStatus} -> ${input.status} is not allowed`)
  }
  const won = sql`EXISTS (SELECT 1 FROM "returns" WHERE "public_id" = ${ret.publicId}
    AND "state" = 'approved' AND "shipment_status" IS ${ret.shipmentStatus})`
  const stmts = [
    auditStatement(
      ctx.platform.db,
      {
        actor: auditActorOf(ctx.actor),
        action: "orders:write",
        entityType: "return",
        entityPublicId: ret.publicId,
        channelId: ctx.channelId,
        after: {
          order: ret.orderPublicId,
          from: ret.shipmentStatus,
          to: input.status,
          returnCode: input.returnCode ?? null,
          carrier: input.carrier ?? null,
          trackingNumber: input.trackingNumber ?? null,
        },
        requestId: ctx.requestId,
      },
      ctx.now,
      won,
    ),
    sqlStatement(sql`UPDATE "returns" SET "shipment_status" = ${input.status},
        "return_code" = coalesce(${input.returnCode ?? null}, "return_code"),
        "shipment_carrier" = coalesce(${input.carrier ?? null}, "shipment_carrier"),
        "tracking_number" = coalesce(${input.trackingNumber ?? null}, "tracking_number"),
        "updated_at" = ${ctx.now}
      WHERE "public_id" = ${ret.publicId} AND "state" = 'approved'
        AND "shipment_status" IS ${ret.shipmentStatus}`),
  ]
  const result = await ctx.platform.atomic(stmts)
  if (!affected(result, stmts.length - 1)) {
    throw new ReturnError("CONFLICT", "return shipment changed")
  }
}
