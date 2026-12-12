import { describeOnTargets } from "@openmers/test-utils"
import { expect, it } from "vitest"
import { count, promoHarness, promotionId } from "./__testing__/harness"
import { createPromotion } from "./createPromotion"
import { duplicatePromotion } from "./duplicatePromotion"
import { getPromotion } from "./getPromotion"
import { setPromotionChannels } from "./setPromotionChannels"

const ACTION = { code: "linePercent", args: { bp: 1000 } }

describeOnTargets("promotion duplicate", (getDb) => {
  it("copies rules and channels disabled, with a free coupon code and no usage", async () => {
    const s = await promoHarness(getDb())
    const source = await createPromotion(s.ctx, {
      name: "Summer",
      couponCode: "SUMMER",
      usageLimit: 5,
      priority: 3,
      actions: [ACTION],
    })
    await setPromotionChannels(s.ctx, {
      publicId: source.publicId,
      channelIds: [s.channelA.publicId, s.channelB.publicId],
    })
    getDb()
      .prepare("UPDATE promotions SET used = 2 WHERE id = ?")
      .run(promotionId(getDb(), source.publicId))

    const first = await duplicatePromotion(s.ctx, { publicId: source.publicId })
    expect(first).toMatchObject({ publicId: expect.stringMatching(/^prm_/), version: 0 })
    expect(await getPromotion(s.ctx, first.publicId)).toMatchObject({
      name: "Summer (copy)",
      enabled: false,
      couponCode: "SUMMER-COPY",
      usageLimit: 5,
      priority: 3,
      used: 0,
      actions: [ACTION],
      channelIds: [s.channelA.publicId, s.channelB.publicId],
    })
    const second = await duplicatePromotion(s.ctx, { publicId: source.publicId })
    expect((await getPromotion(s.ctx, second.publicId))?.couponCode).toBe("SUMMER-COPY-2")
    expect(count(getDb(), "audit_log", "after LIKE '%duplicatedFrom%'")).toBe(2)
  })

  it("keeps an automatic promotion without a coupon code", async () => {
    const s = await promoHarness(getDb())
    const source = await createPromotion(s.ctx, { name: "Auto" })
    const copy = await duplicatePromotion(s.ctx, { publicId: source.publicId })
    expect((await getPromotion(s.ctx, copy.publicId))?.couponCode).toBeNull()
  })

  it("returns NOT_FOUND for an unknown promotion", async () => {
    const s = await promoHarness(getDb())
    await expect(duplicatePromotion(s.ctx, { publicId: "prm_missing" })).rejects.toMatchObject({
      code: "NOT_FOUND",
    })
  })
})
