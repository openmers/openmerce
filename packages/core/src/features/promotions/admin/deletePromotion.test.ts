import { describeOnTargets } from "@openmers/test-utils"
import { expect, it } from "vitest"
import { count, promoHarness, promotionId, seedUsage } from "./__testing__/harness"
import { createPromotion } from "./createPromotion"
import { deletePromotion } from "./deletePromotion"
import { getPromotion } from "./getPromotion"

describeOnTargets("promotion delete", (getDb) => {
  it("refuses a promotion with usage rows (disable it instead) and keeps it", async () => {
    const s = await promoHarness(getDb())
    const created = await createPromotion(s.ctx, { name: "Used" })
    seedUsage(getDb(), promotionId(getDb(), created.publicId))

    await expect(deletePromotion(s.ctx, { publicId: created.publicId })).rejects.toMatchObject({
      code: "CONFLICT",
    })
    expect(await getPromotion(s.ctx, created.publicId)).not.toBeNull()
    expect(count(getDb(), "promotion_channels")).toBe(1)
  })

  it("deletes an unused promotion and its channel links", async () => {
    const s = await promoHarness(getDb())
    const created = await createPromotion(s.ctx, { name: "Unused" })
    await deletePromotion(s.ctx, { publicId: created.publicId })
    expect(await getPromotion(s.ctx, created.publicId)).toBeNull()
    expect(count(getDb(), "promotion_channels")).toBe(0)
  })

  it("returns NOT_FOUND for an unknown promotion", async () => {
    const s = await promoHarness(getDb())
    await expect(deletePromotion(s.ctx, { publicId: "prm_missing" })).rejects.toMatchObject({
      code: "NOT_FOUND",
    })
  })
})
