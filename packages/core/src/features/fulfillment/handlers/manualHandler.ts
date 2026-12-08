import type { FulfillmentHandler } from "./types"

/** Default handler (10-kargo §6): no external call, the pending shipment is ready for the admin. */
export const manualHandler: FulfillmentHandler = {
  code: "manual",
  prepare: () => undefined,
}
