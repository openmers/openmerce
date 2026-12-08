import { sql } from "drizzle-orm"
import { sqlStatement } from "../../../platform"
import {
  type ReturnCtx,
  ReturnError,
  type ReturnKind,
  type ReturnShipmentStatus,
  type ReturnState,
} from "./types"

export type ReturnLine = { orderLineId: number; quantity: number; restockable: boolean }

export type ReturnRow = {
  id: number
  publicId: string
  state: ReturnState
  kind: ReturnKind
  shipmentStatus: ReturnShipmentStatus | null
  orderId: number
  orderPublicId: string
  lines: ReturnLine[]
}

type StoredLine = { order_line_id?: unknown; quantity?: unknown; restockable?: unknown }

/** `returns.lines` is a JSON array (raw `batch` returns text); tolerate a parsed array too. */
export function parseStoredLines(value: unknown): ReturnLine[] {
  const raw = typeof value === "string" ? JSON.parse(value) : value
  if (!Array.isArray(raw)) return []
  return (raw as StoredLine[]).flatMap((line) => {
    const orderLineId = Number(line.order_line_id)
    const quantity = Number(line.quantity)
    if (!Number.isSafeInteger(orderLineId) || !Number.isSafeInteger(quantity)) return []
    return [{ orderLineId, quantity, restockable: Boolean(line.restockable) }]
  })
}

/** One return inside the channel; another channel's id reads as missing. */
export async function loadReturn(
  ctx: Pick<ReturnCtx, "platform" | "channelId">,
  returnPublicId: string,
): Promise<ReturnRow> {
  const [rows = []] = await ctx.platform.batch([
    sqlStatement(sql`SELECT r."id", r."public_id", r."state", r."kind", r."shipment_status",
        r."lines", r."order_id", o."public_id" AS "order_public_id"
      FROM "returns" r JOIN "orders" o ON o."id" = r."order_id"
      WHERE r."public_id" = ${returnPublicId} AND o."channel_id" = ${ctx.channelId}`),
  ])
  const row = rows[0]
  if (!row) throw new ReturnError("NOT_FOUND", "return not found")
  return {
    id: Number(row.id),
    publicId: String(row.public_id),
    state: String(row.state) as ReturnState,
    kind: String(row.kind) as ReturnKind,
    shipmentStatus:
      row.shipment_status == null ? null : (String(row.shipment_status) as ReturnShipmentStatus),
    orderId: Number(row.order_id),
    orderPublicId: String(row.order_public_id),
    lines: parseStoredLines(row.lines),
  }
}
