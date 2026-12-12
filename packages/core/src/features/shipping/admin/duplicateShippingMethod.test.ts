import { describeOnTargets } from "@openmers/test-utils"
import { expect, it } from "vitest"
import { count, shippingMethodHarness } from "./__testing__/harness"
import { createShippingMethod } from "./createShippingMethod"
import { duplicateShippingMethod } from "./duplicateShippingMethod"
import { getShippingMethod } from "./getShippingMethod"

describeOnTargets("shipping method duplicate", (getDb) => {
  it("copies rates and rules with no channels, audited", async () => {
    const s = await shippingMethodHarness(getDb())
    const source = await createShippingMethod(s.ctx, {
      name: "Express",
      calculatorCode: "flat",
      calculatorArgs: { amount: 900 },
      checkerCode: "default",
      checkerArgs: { minAmount: 1000 },
      taxCategoryCode: "standard",
    })

    const result = await duplicateShippingMethod(s.ctx, { publicId: source.publicId })
    expect(result.publicId).toMatch(/^shm_/)
    expect(result.publicId).not.toBe(source.publicId)
    const original = await getShippingMethod(s.ctx, source.publicId)
    const copy = await getShippingMethod(s.ctx, result.publicId)
    expect(copy).toMatchObject({
      name: "Express (copy)",
      zoneId: null,
      checkerCode: "default",
      checkerArgs: { minAmount: 1000 },
      calculatorCode: "flat",
      calculatorArgs: { amount: 900 },
      taxCategoryCode: "standard",
      channelIds: [],
    })
    expect(original?.channelIds).toEqual([s.channelA.publicId])
    expect(
      count(
        getDb(),
        "audit_log",
        `entity_public_id = '${result.publicId}' AND after LIKE '%duplicatedFrom%'`,
      ),
    ).toBe(1)
    expect(count(getDb(), "outbox", "event = 'shipping_method.changed'")).toBe(2)
  })

  it("rejects an unknown method", async () => {
    const s = await shippingMethodHarness(getDb())
    await expect(duplicateShippingMethod(s.ctx, { publicId: "shm_missing" })).rejects.toMatchObject(
      { code: "NOT_FOUND" },
    )
  })
})
