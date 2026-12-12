import { describe, expect, it } from "vitest"
import { returnKindLabel, returnStateLabel } from "./returnLabels"

describe("return labels", () => {
  it("maps every return state", () => {
    expect(returnStateLabel("requested")).toBe("Requested")
    expect(returnStateLabel("approved")).toBe("Approved")
    expect(returnStateLabel("received")).toBe("Received")
    expect(returnStateLabel("rejected")).toBe("Rejected")
  })

  it("maps every return kind", () => {
    expect(returnKindLabel("withdrawal")).toBe("Withdrawal")
    expect(returnKindLabel("other")).toBe("Return")
  })

  it("falls back to the raw value", () => {
    expect(returnStateLabel("archived")).toBe("archived")
    expect(returnKindLabel("toString")).toBe("toString")
  })
})
