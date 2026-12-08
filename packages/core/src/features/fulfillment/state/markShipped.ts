import { sql } from "drizzle-orm"
import type { FulfillmentCtx } from "../types"
import { applyFulfillmentState } from "./applyState"
import { loadFulfillment } from "./loadFulfillment"

/** pending → shipped, optionally filling in the carrier and tracking number. */
export async function markShipped(
  ctx: FulfillmentCtx,
  input: { fulfillmentPublicId: string; carrier?: string; trackingNumber?: string },
): Promise<void> {
  const fulfillment = await loadFulfillment(ctx, input.fulfillmentPublicId)
  const carrier = input.carrier === undefined ? sql`` : sql`, "carrier" = ${input.carrier}`
  const tracking =
    input.trackingNumber === undefined ? sql`` : sql`, "tracking_number" = ${input.trackingNumber}`
  await applyFulfillmentState(ctx, {
    fulfillment,
    to: "shipped",
    set: sql`${carrier}${tracking}`,
    refresh: false,
  })
}
