import { roundLine } from "./roundLine"

/** Basis points of one whole (20% = 2000). */
export const BPS_ONE = 10_000

/** Applies a basis-point rate to a minor-unit amount, rounding once through `roundLine`. */
export function applyBps(amount: number, bp: number): number {
  return roundLine((amount * bp) / BPS_ONE)
}
