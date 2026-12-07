import { describe, expect, it } from "vitest"
import { buildCreate, emptyPayment } from "./paymentsForm"

describe("buildCreate", () => {
  it("rejects the reserved code `new`", () => {
    const result = buildCreate({
      ...emptyPayment,
      code: "new",
      name: "Bank",
      handler: {
        accountName: "Ada",
        iban: "TR000000000000000000000000",
        expiresInHours: "72",
      },
    })
    expect(result.errors.code).toBe("The code `new` is reserved.")
  })

  it("does not send a position when the input is empty", () => {
    const result = buildCreate({
      ...emptyPayment,
      code: "bankTransfer",
      name: "Bank",
      position: " ",
      handler: {
        accountName: "Ada",
        iban: "TR000000000000000000000000",
        expiresInHours: "72",
      },
    })
    expect(result.errors).toEqual({})
    expect(result.input).not.toHaveProperty("position")
  })
})
