import { manualHandler } from "./manualHandler"
import type { FulfillmentHandler } from "./types"

/** Handler registry keyed by `fulfillments.handler_code`; only the core `manual` handler exists. */
export const FULFILLMENT_HANDLERS: Readonly<Record<string, FulfillmentHandler>> = {
  manual: manualHandler,
}

export function getFulfillmentHandler(code: string): FulfillmentHandler | undefined {
  return FULFILLMENT_HANDLERS[code]
}
