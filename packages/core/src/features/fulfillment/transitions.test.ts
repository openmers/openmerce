import { describe, expect, it } from "vitest"
import { canFulfillmentTransition, FULFILLMENT_TRANSITIONS } from "./transitions"

describe("fulfillment transitions", () => {
  it("pending can ship or cancel", () => {
    expect(canFulfillmentTransition("pending", "shipped")).toBe(true)
    expect(canFulfillmentTransition("pending", "cancelled")).toBe(true)
    expect(canFulfillmentTransition("pending", "delivered")).toBe(false)
  })

  it("shipped can only be delivered, terminal states are closed", () => {
    expect(FULFILLMENT_TRANSITIONS.shipped).toEqual(["delivered"])
    expect(FULFILLMENT_TRANSITIONS.delivered).toEqual([])
    expect(FULFILLMENT_TRANSITIONS.cancelled).toEqual([])
    expect(canFulfillmentTransition("shipped", "cancelled")).toBe(false)
    expect(canFulfillmentTransition("delivered", "shipped")).toBe(false)
  })
})
