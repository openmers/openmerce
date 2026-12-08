import { sql } from "drizzle-orm"
import { enqueueStatement } from "../../outbox"
import type { FulfillmentCtx } from "../types"
import { applyFulfillmentState } from "./applyState"
import { loadFulfillment } from "./loadFulfillment"

/** shipped → delivered; `delivered_at` starts the withdrawal window and the derived column is refreshed. */
export async function markDelivered(
  ctx: FulfillmentCtx,
  input: { fulfillmentPublicId: string },
): Promise<void> {
  const fulfillment = await loadFulfillment(ctx, input.fulfillmentPublicId)
  await applyFulfillmentState(ctx, {
    fulfillment,
    to: "delivered",
    set: sql`, "delivered_at" = ${ctx.now}`,
    refresh: true,
    extra: (won) => [
      enqueueStatement(
        ctx.platform.db,
        {
          kind: "event",
          event: "fulfillment.delivered",
          payload: { order: fulfillment.orderPublicId, fulfillment: fulfillment.publicId },
        },
        ctx.now,
        won,
      ),
    ],
  })
}
