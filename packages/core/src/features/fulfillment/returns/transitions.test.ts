import { describe, expect, it } from "vitest"
import { canReturnTransition, RETURN_TRANSITIONS } from "./transitions"

describe("return transitions", () => {
  it("requested can be approved or rejected", () => {
    expect(canReturnTransition("requested", "approved")).toBe(true)
    expect(canReturnTransition("requested", "rejected")).toBe(true)
    expect(canReturnTransition("requested", "received")).toBe(false)
  })

  it("approved can be received or rejected; terminal states are closed", () => {
    expect(RETURN_TRANSITIONS.approved).toEqual(["received", "rejected"])
    expect(canReturnTransition("approved", "requested")).toBe(false)
    expect(RETURN_TRANSITIONS.received).toEqual([])
    expect(RETURN_TRANSITIONS.rejected).toEqual([])
    expect(canReturnTransition("received", "approved")).toBe(false)
    expect(canReturnTransition("rejected", "requested")).toBe(false)
  })
})
