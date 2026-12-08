import type { ReturnState } from "./types"

/**
 * Return `state` transition table (10-kargo §3, data). A customer opens `requested`; an admin
 * approves or rejects it, and only an approved return can be received. Terminal states close.
 */
export const RETURN_TRANSITIONS: Readonly<Record<ReturnState, readonly ReturnState[]>> = {
  requested: ["approved", "rejected"],
  approved: ["received", "rejected"],
  received: [],
  rejected: [],
}

export function canReturnTransition(from: ReturnState, to: ReturnState): boolean {
  return RETURN_TRANSITIONS[from].includes(to)
}
