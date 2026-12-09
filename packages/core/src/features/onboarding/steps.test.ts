import { describe, expect, it } from "vitest"
import { pendingSteps, type SetupStep } from "./steps"

const step = (key: SetupStep["key"], done: boolean): SetupStep => ({ key, done })

describe("pendingSteps", () => {
  it("returns pending keys in input order", () => {
    expect(
      pendingSteps([
        step("payment_method", false),
        step("shipping_method", true),
        step("product", false),
        step("tax", true),
        step("domain", false),
      ]),
    ).toEqual(["payment_method", "product", "domain"])
  })

  it("returns an empty list when every step is done", () => {
    expect(pendingSteps([step("product", true), step("email", true)])).toEqual([])
  })
})
