import { orders } from "@openmers/db"
import { sql } from "drizzle-orm"
import { type Platform, sqlStatement } from "../../../platform"
import { allowAllScope, type CompiledScope, withScope } from "../../auth"
import { OrderNoteError } from "./types"

/** Channel and record-level filter for the owning order; a note always reads through it. */
export function orderScope(input: {
  orderPublicId: string
  channelId: number
  scope?: CompiledScope
}) {
  return withScope(input.scope ?? allowAllScope(), {
    table: orders,
    where: sql`"orders"."public_id" = ${input.orderPublicId} AND "orders"."channel_id" = ${input.channelId}`,
  }).where
}

/** Internal id of the order; an unknown or out-of-scope order is `NOT_FOUND`. */
export async function resolveOrderId(
  platform: Pick<Platform, "batch">,
  input: { orderPublicId: string; channelId: number; scope?: CompiledScope },
): Promise<number> {
  const where = orderScope(input)
  const [rows = []] = await platform.batch([
    sqlStatement(sql`SELECT "orders"."id" FROM "orders" WHERE ${where ?? sql`1 = 1`}`),
  ])
  const row = rows[0]
  if (!row) throw new OrderNoteError("NOT_FOUND", "order not found")
  return Number(row.id)
}
