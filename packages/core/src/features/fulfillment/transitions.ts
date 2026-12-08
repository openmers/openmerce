import type { FulfillmentState } from "./types"

/**
 * Fulfillment `state` transition table (10-kargo §2, data). A shipment is written `pending`; the
 * carrier step moves it to `shipped`, delivery to `delivered`; cancelling is only possible while
 * pending (stock is restored). Terminal states have no way out.
 */
export const FULFILLMENT_TRANSITIONS: Readonly<
  Record<FulfillmentState, readonly FulfillmentState[]>
> = {
  pending: ["shipped", "cancelled"],
  shipped: ["delivered"],
  delivered: [],
  cancelled: [],
}

export function canFulfillmentTransition(from: FulfillmentState, to: FulfillmentState): boolean {
  return FULFILLMENT_TRANSITIONS[from].includes(to)
}
