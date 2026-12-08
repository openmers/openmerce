import { orders } from "@openmers/db"
import { sql } from "drizzle-orm"
import { type Platform, sqlStatement } from "../../../platform"
import { allowAllScope, type CompiledScope, withScope } from "../../auth"
import { FulfillmentError } from "../types"

export type FulfillmentLineView = { orderLinePublicId: string; quantity: number }

export type FulfillmentView = {
  publicId: string
  state: string
  kind: string
  carrier: string | null
  trackingNumber: string | null
  trackingUrlTemplate: string | null
  deliveredAt: number | null
  createdAt: number
  lines: FulfillmentLineView[]
}

export type ListFulfillmentsInput = {
  orderPublicId: string
  channelId: number
  /** Admin record-level policy; absent means unrestricted. */
  scope?: CompiledScope
}

/** Every shipment of one order (channel-scoped); a missing order is `NOT_FOUND`. */
export async function listFulfillments(
  platform: Pick<Platform, "batch">,
  input: ListFulfillmentsInput,
): Promise<FulfillmentView[]> {
  const where = withScope(input.scope ?? allowAllScope(), {
    table: orders,
    where: sql`"orders"."public_id" = ${input.orderPublicId} AND "orders"."channel_id" = ${input.channelId}`,
  }).where
  const [orderRows = [], rows = [], lineRows = []] = await platform.batch([
    sqlStatement(sql`SELECT 1 FROM "orders" WHERE ${where ?? sql`1 = 1`}`),
    sqlStatement(sql`SELECT f."id", f."public_id", f."state", f."kind", f."carrier",
        f."tracking_number", f."tracking_url_template", f."delivered_at", f."created_at"
      FROM "fulfillments" f JOIN "orders" ON "orders"."id" = f."order_id"
      WHERE ${where ?? sql`1 = 1`} ORDER BY f."id"`),
    sqlStatement(sql`SELECT fl."fulfillment_id", fl."quantity", l."public_id" AS "order_line_public_id"
      FROM "fulfillment_lines" fl
      JOIN "fulfillments" f ON f."id" = fl."fulfillment_id"
      JOIN "orders" ON "orders"."id" = f."order_id"
      JOIN "order_lines" l ON l."id" = fl."order_line_id"
      WHERE ${where ?? sql`1 = 1`} ORDER BY fl."fulfillment_id"`),
  ])
  if (!orderRows[0]) throw new FulfillmentError("NOT_FOUND", "order not found")
  const linesBy = new Map<number, FulfillmentLineView[]>()
  for (const row of lineRows) {
    const id = Number(row.fulfillment_id)
    const list = linesBy.get(id) ?? []
    list.push({
      orderLinePublicId: String(row.order_line_public_id),
      quantity: Number(row.quantity),
    })
    linesBy.set(id, list)
  }
  return rows.map((row) => ({
    publicId: String(row.public_id),
    state: String(row.state),
    kind: String(row.kind),
    carrier: row.carrier == null ? null : String(row.carrier),
    trackingNumber: row.tracking_number == null ? null : String(row.tracking_number),
    trackingUrlTemplate:
      row.tracking_url_template == null ? null : String(row.tracking_url_template),
    deliveredAt: row.delivered_at == null ? null : Number(row.delivered_at),
    createdAt: Number(row.created_at),
    lines: linesBy.get(Number(row.id)) ?? [],
  }))
}
