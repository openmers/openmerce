// Readable labels for return states and kinds; unknown values fall back to the raw string.
const STATE_LABELS: Record<string, string> = {
  requested: "Requested",
  approved: "Approved",
  received: "Received",
  rejected: "Rejected",
}

const KIND_LABELS: Record<string, string> = {
  withdrawal: "Withdrawal",
  other: "Return",
}

export function returnStateLabel(state: string): string {
  return (Object.hasOwn(STATE_LABELS, state) && STATE_LABELS[state]) || state
}

export function returnKindLabel(kind: string): string {
  return (Object.hasOwn(KIND_LABELS, kind) && KIND_LABELS[kind]) || kind
}
