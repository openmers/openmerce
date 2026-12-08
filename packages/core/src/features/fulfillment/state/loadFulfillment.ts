import { sql } from "drizzle-orm"
import { sqlStatement } from "../../../platform"
import { type FulfillmentCtx, FulfillmentError, type FulfillmentState } from "../types"

export type FulfillmentRow = {
  id: number
  publicId: string
  state: FulfillmentState
  orderId: number
  orderPublicId: string
}

/** One shipment inside the channel; another channel's id reads as missing. */
export async function loadFulfillment(
  ctx: Pick<FulfillmentCtx, "platform" | "channelId">,
  fulfillmentPublicId: string,
): Promise<FulfillmentRow> {
  const [rows = []] = await ctx.platform.batch([
    sqlStatement(sql`SELECT f."id", f."public_id", f."state", f."order_id", o."public_id" AS "order_public_id"
      FROM "fulfillments" f JOIN "orders" o ON o."id" = f."order_id"
      WHERE f."public_id" = ${fulfillmentPublicId} AND o."channel_id" = ${ctx.channelId}`),
  ])
  const row = rows[0]
  if (!row) throw new FulfillmentError("NOT_FOUND", "fulfillment not found")
  return {
    id: Number(row.id),
    publicId: String(row.public_id),
    state: String(row.state) as FulfillmentState,
    orderId: Number(row.order_id),
    orderPublicId: String(row.order_public_id),
  }
}
