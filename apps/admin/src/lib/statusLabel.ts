// Readable labels for order, payment, fulfillment, shipment, return, customer, outbox and page states.
// One map is enough: a code shared by several sets (e.g. "cancelled") reads the same everywhere.
const LABELS: Record<string, string> = {
  placed: "Placed",
  completed: "Completed",
  cancelled: "Cancelled",
  awaiting: "Awaiting",
  authorized: "Authorized",
  paid: "Paid",
  partially_refunded: "Partially refunded",
  refunded: "Refunded",
  settled: "Settled",
  declined: "Declined",
  unfulfilled: "Unfulfilled",
  partially_fulfilled: "Partially fulfilled",
  fulfilled: "Fulfilled",
  delivered: "Delivered",
  returned: "Returned",
  pending: "Pending",
  shipped: "Shipped",
  requested: "Requested",
  approved: "Approved",
  received: "Received",
  rejected: "Rejected",
  active: "Active",
  disabled: "Disabled",
  anonymized: "Anonymized",
  sending: "Sending",
  sent: "Sent",
  failed: "Failed",
  dead: "Dead",
  draft: "Draft",
  published: "Published",
}

/** Display text for a state code; unknown codes fall back to the raw value. */
export function statusLabel(code: string): string {
  return (Object.hasOwn(LABELS, code) && LABELS[code]) || code
}

const RETURN_KINDS: Record<string, string> = {
  withdrawal: "Withdrawal",
  other: "Return",
}

/** Display text for a return kind; unknown kinds fall back to the raw value. */
export function returnKindLabel(kind: string): string {
  return (Object.hasOwn(RETURN_KINDS, kind) && RETURN_KINDS[kind]) || kind
}
