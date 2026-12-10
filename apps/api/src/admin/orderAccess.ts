import { RpcError } from "@openmers/contract"
import { getOrder } from "@openmers/core"
import { fulfillments, orders, payments } from "@openmers/db"
import { eq } from "drizzle-orm"
import type { ApiContext } from "../rpc/base"
import { adminScope } from "./accessScope"

/** An order outside the request channel or the admin's orders policy reads as 404. */
export async function assertOrderAccess(context: ApiContext, publicId: string): Promise<void> {
  const order = await getOrder(context.platform, {
    orderPublicId: publicId,
    channelId: context.ctx.channel.id,
    scope: await adminScope(context, "orders"),
  })
  if (!order) throw new RpcError("NOT_FOUND")
}

/**
 * The same check for routes addressed by a record of an order. A record with no order (unknown id, or
 * a payment that is not settled yet) passes; the core call reports it.
 */
export async function assertChildOrderAccess(
  context: ApiContext,
  child: "fulfillment" | "payment",
  childPublicId: string,
): Promise<void> {
  const table = child === "fulfillment" ? fulfillments : payments
  const [row] = await context.platform.db
    .select({ order: orders.publicId })
    .from(table)
    .innerJoin(orders, eq(orders.id, table.orderId))
    .where(eq(table.publicId, childPublicId))
    .limit(1)
  if (row) await assertOrderAccess(context, row.order)
}
