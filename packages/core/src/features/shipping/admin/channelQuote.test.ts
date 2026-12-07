import { describeOnTargets } from "@openmers/test-utils"
import { expect, it } from "vitest"
import { loadShippingMethods } from "../queries/loadShippingMethods"
import { quoteShipping } from "../quote/quoteShipping"
import { shippingMethodHarness } from "./__testing__/harness"
import { createShippingMethod } from "./createShippingMethod"
import { setShippingMethodChannels } from "./setShippingMethodChannels"

describeOnTargets("shipping method channel quote", (getDb) => {
  it("a method assigned only to channel B is quoted for B and not for A", async () => {
    const s = await shippingMethodHarness(getDb())
    const created = await createShippingMethod(s.ctx, {
      name: "Express",
      calculatorCode: "flat",
      calculatorArgs: { amount: 900 },
      taxCategoryCode: "standard",
    })
    // create linked it to A; move it to B only.
    await setShippingMethodChannels(s.ctx, {
      publicId: created.publicId,
      channelIds: [s.channelB.publicId],
    })

    const methods = await loadShippingMethods(s.p)
    const input = {
      methods,
      lines: [
        {
          variantId: 1,
          quantity: 1,
          physical: true,
          weight: 500,
          length: 100,
          width: 100,
          height: 100,
        },
      ],
      address: null,
      zones: [],
      subtotal: 1000,
      stockAt: () => 0,
    }
    const forA = quoteShipping({ ...input, channelId: s.channelA.id })
    const forB = quoteShipping({ ...input, channelId: s.channelB.id })
    expect(forA.options).toEqual([])
    expect(forB.options.map((option) => option.publicId)).toEqual([created.publicId])
    expect(forB.options[0]?.amount).toBe(900)
  })
})
