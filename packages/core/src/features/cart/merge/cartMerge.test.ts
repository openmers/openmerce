import { expect, it } from "vitest"
import { mergeCarts } from "./cartMerge"

it("adds same variants, caps, keeps order", () => {
  expect(
    mergeCarts(
      [
        { variantId: 1, quantity: 2 },
        { variantId: 2, quantity: 9 },
      ],
      [
        { variantId: 3, quantity: 1 },
        { variantId: 2, quantity: 5 },
      ],
      10,
    ),
  ).toEqual([
    { variantId: 1, quantity: 2 },
    { variantId: 2, quantity: 10 },
    { variantId: 3, quantity: 1 },
  ])
})
