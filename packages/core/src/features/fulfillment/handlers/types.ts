/**
 * A fulfillment handler talks to a carrier (label, tracking). The core ships one handler, `manual`:
 * an admin enters the carrier and tracking number and marks the shipment. Provider handlers are
 * outbox steps in later slices; they implement the same interface and are looked up by
 * `handler_code`.
 */
export type FulfillmentHandler = {
  code: string
  /**
   * Called after the `pending` row is written; a real handler fetches the label/tracking. The core
   * `manual` handler is a no-op: the row is already ready for the admin.
   */
  prepare?: (input: { fulfillmentPublicId: string; now: number }) => Promise<void> | void
}
