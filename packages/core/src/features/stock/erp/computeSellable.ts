/** Sellable quantity from an ERP count minus open reservations and paid-but-unconfirmed orders; never negative. */
export function computeSellable(input: {
  erpQty: number
  openReservations: number
  paidUnconfirmed: number
}): number {
  return Math.max(0, input.erpQty - input.openReservations - input.paidUnconfirmed)
}
