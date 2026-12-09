import { expect, it } from "vitest"
import { computeSellable } from "./computeSellable"

it("subtracts holds and floors at zero", () => {
  expect(computeSellable({ erpQty: 10, openReservations: 3, paidUnconfirmed: 2 })).toBe(5)
  expect(computeSellable({ erpQty: 1, openReservations: 3, paidUnconfirmed: 2 })).toBe(0)
})
