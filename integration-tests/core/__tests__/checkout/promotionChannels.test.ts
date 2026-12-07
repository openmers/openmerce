import {
  applyPromotions,
  compilePromotions,
  createPromotion,
  loadChannels,
  loadPromotions,
  type PromoCart,
  setPromotionChannels,
} from "@openmers/core"
import { createChannel, describeOnTargets } from "@openmers/test-utils"
import { expect, it } from "vitest"
import { NOW } from "../catalog/helpers"
import { seedCheckout } from "./helpers"

function cart(channelId: number): PromoCart {
  return {
    channelId,
    lines: [
      {
        key: "line-1",
        variantId: 1,
        productId: 1,
        quantity: 1,
        amount: 1000,
        priceType: "base",
      },
    ],
    shipping: 0,
    customerId: null,
    customerGroupIds: [],
    companyId: null,
    couponCodes: [],
    data: {},
  }
}

describeOnTargets("promotion channel assignment", (getDb) => {
  it("applies only in the channel it is assigned to", async () => {
    const s = await seedCheckout(getDb(), { a: 5, b: 5 })
    await createChannel(s.p, { isDefault: false, publicId: "chn_second", code: "second" }, NOW)
    const channelB = (await loadChannels(s.p)).find((channel) => channel.publicId === "chn_second")
    if (!channelB) throw new Error("second channel missing")

    const created = await createPromotion(s.ctx, {
      name: "B only",
      conditions: [],
      actions: [{ code: "linePercent", args: { bp: 1000 } }],
    })
    await setPromotionChannels(s.ctx, {
      publicId: created.publicId,
      channelIds: [channelB.publicId],
    })

    const { rows, links } = await loadPromotions(s.p)
    const byChannel = compilePromotions(rows, links).byChannel

    const inA = applyPromotions({
      promotions: byChannel.get(s.ctx.channel.id) ?? [],
      cart: cart(s.ctx.channel.id),
      now: NOW,
    })
    expect(inA.results).toEqual([])

    const inB = applyPromotions({
      promotions: byChannel.get(channelB.id) ?? [],
      cart: cart(channelB.id),
      now: NOW,
    })
    expect(inB.results).toHaveLength(1)
    expect(inB.lineDiscounts["line-1"]).toBe(100)
  })
})
