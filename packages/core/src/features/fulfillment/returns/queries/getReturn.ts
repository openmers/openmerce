import { sql } from "drizzle-orm"
import { sqlStatement } from "../../../../platform"
import { parseStoredLines } from "../loadReturn"
import {
  type ReturnCtx,
  ReturnError,
  type ReturnKind,
  type ReturnShipmentStatus,
  type ReturnState,
} from "../types"

export type ReturnLineView = { orderLinePublicId: string; quantity: number; restockable: boolean }

export type ReturnView = {
  publicId: string
  orderPublicId: string
  state: ReturnState
  kind: ReturnKind
  reason: string | null
  noticeChannel: string | null
  noticeAt: number | null
  returnCode: string | null
  shipmentStatus: ReturnShipmentStatus | null
  shipmentCarrier: string | null
  trackingNumber: string | null
  rejectionReason: string | null
  createdAt: number
  lines: ReturnLineView[]
}

/** One return with its lines; `orderLinePublicId` is resolved from the internal stored ids. */
export async function getReturn(
  ctx: Pick<ReturnCtx, "platform" | "channelId">,
  returnPublicId: string,
): Promise<ReturnView> {
  const [rows = [], lineRows = []] = await ctx.platform.batch([
    sqlStatement(sql`SELECT r."public_id", r."state", r."kind", r."reason", r."notice_channel",
        r."notice_at", r."return_code", r."shipment_status", r."shipment_carrier",
        r."tracking_number", r."rejection_reason", r."created_at", r."lines",
        o."public_id" AS "order_public_id"
      FROM "returns" r JOIN "orders" o ON o."id" = r."order_id"
      WHERE r."public_id" = ${returnPublicId} AND o."channel_id" = ${ctx.channelId}`),
    sqlStatement(sql`SELECT l."id", l."public_id" FROM "order_lines" l
      JOIN "returns" r ON r."order_id" = l."order_id"
      WHERE r."public_id" = ${returnPublicId}`),
  ])
  const row = rows[0]
  if (!row) throw new ReturnError("NOT_FOUND", "return not found")
  const publicById = new Map<number, string>()
  for (const line of lineRows) publicById.set(Number(line.id), String(line.public_id))
  return {
    publicId: String(row.public_id),
    orderPublicId: String(row.order_public_id),
    state: String(row.state) as ReturnState,
    kind: String(row.kind) as ReturnKind,
    reason: row.reason == null ? null : String(row.reason),
    noticeChannel: row.notice_channel == null ? null : String(row.notice_channel),
    noticeAt: row.notice_at == null ? null : Number(row.notice_at),
    returnCode: row.return_code == null ? null : String(row.return_code),
    shipmentStatus:
      row.shipment_status == null ? null : (String(row.shipment_status) as ReturnShipmentStatus),
    shipmentCarrier: row.shipment_carrier == null ? null : String(row.shipment_carrier),
    trackingNumber: row.tracking_number == null ? null : String(row.tracking_number),
    rejectionReason: row.rejection_reason == null ? null : String(row.rejection_reason),
    createdAt: Number(row.created_at),
    lines: parseStoredLines(row.lines).map((line) => ({
      orderLinePublicId: publicById.get(line.orderLineId) ?? "",
      quantity: line.quantity,
      restockable: line.restockable,
    })),
  }
}
