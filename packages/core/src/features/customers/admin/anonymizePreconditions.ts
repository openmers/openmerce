import { orderStates, orders, returnStates, returns } from "@openmers/db"
import { and, eq, inArray, sql } from "drizzle-orm"
import type { Platform } from "../../../platform"

/** Blocker kinds reported by the erasure preconditions (no ids or personal data). */
export type AnonymizeBlockerKind = "open_orders" | "open_returns"

export type AnonymizePreconditionResult = {
  openOrders: number
  openReturns: number
  blockers: AnonymizeBlockerKind[]
}

/** Derived from the schema enums so a newly added state counts as open until classified closed. */
const CLOSED_ORDER_STATES = ["completed", "cancelled"]
const CLOSED_RETURN_STATES = ["received", "rejected"]

const OPEN_ORDER_STATES = orderStates.filter((state) => !CLOSED_ORDER_STATES.includes(state))
const OPEN_RETURN_STATES = returnStates.filter((state) => !CLOSED_RETURN_STATES.includes(state))

/**
 * Erasure preconditions (`02-asama-2-ticaret.md` §24.9): a customer can only be anonymized once
 * every order has reached a terminal state and every return is closed. Anonymizing mid-fulfilment
 * would break shipping and refunds because those snapshots keep referring to the erased identity.
 */
export async function checkAnonymizePreconditions(
  platform: Platform,
  customerId: number,
): Promise<AnonymizePreconditionResult> {
  const db = platform.db
  const [orderRow] = await db
    .select({ count: sql<number>`count(*)` })
    .from(orders)
    .where(and(eq(orders.customerId, customerId), inArray(orders.state, OPEN_ORDER_STATES)))
  const [returnRow] = await db
    .select({ count: sql<number>`count(*)` })
    .from(returns)
    .innerJoin(orders, eq(returns.orderId, orders.id))
    .where(and(eq(orders.customerId, customerId), inArray(returns.state, OPEN_RETURN_STATES)))

  const openOrders = Number(orderRow?.count ?? 0)
  const openReturns = Number(returnRow?.count ?? 0)
  const blockers: AnonymizeBlockerKind[] = []
  if (openOrders > 0) blockers.push("open_orders")
  if (openReturns > 0) blockers.push("open_returns")
  return { openOrders, openReturns, blockers }
}
