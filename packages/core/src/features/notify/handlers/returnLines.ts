// Loads a return of the given order with its lines resolved to order-line names; shared by the
// return notification handlers. `null` when the return is missing or has no lines.
import { orderLines, returns } from "@openmers/db"
import { and, eq, inArray } from "drizzle-orm"
import type { Platform } from "../../../platform"

export async function loadReturnLines(
  p: Pick<Platform, "db">,
  orderId: number,
  returnPublicId: string,
) {
  const [ret] = await p.db
    .select({
      lines: returns.lines,
      returnCode: returns.returnCode,
      carrier: returns.shipmentCarrier,
      rejectionReason: returns.rejectionReason,
    })
    .from(returns)
    .where(and(eq(returns.publicId, returnPublicId), eq(returns.orderId, orderId)))
    .limit(1)
  if (!ret) return null

  const stored = Array.isArray(ret.lines) ? ret.lines : []
  if (stored.length === 0) return null
  const ids = stored.map((line) => line.order_line_id)
  const rows = await p.db
    .select({
      id: orderLines.id,
      name: orderLines.name,
      personalization: orderLines.personalization,
    })
    .from(orderLines)
    .where(inArray(orderLines.id, ids))
  const byId = new Map(rows.map((row) => [row.id, row]))
  const lines = stored.map((line) => {
    const row = byId.get(line.order_line_id)
    return {
      name: row?.name ?? "",
      quantity: line.quantity,
      personalization: row?.personalization ?? null,
    }
  })
  return {
    lines,
    returnCode: ret.returnCode,
    carrier: ret.carrier,
    rejectionReason: ret.rejectionReason,
  }
}
