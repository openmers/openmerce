import type { Ctx } from "@openmers/core"
import {
  applyTaxPreset,
  type Channel,
  createDefaultChannel,
  createShippingMethod,
  loadChannels,
  loadShippingMethods,
  type Platform,
} from "@openmers/core"
import { SEED } from "./constants"

/** The default channel, created only when the database has none. */
export async function ensureChannel(
  platform: Platform,
  now: number,
  log: (line: string) => void,
): Promise<Channel> {
  const channels = await loadChannels(platform)
  const existing = channels.find((channel) => channel.isDefault) ?? channels[0]
  if (existing) return existing

  const publicId = await createDefaultChannel(
    platform,
    {
      publicId: SEED.channelPublicId,
      code: SEED.channelCode,
      currency: "USD",
      lang: "en",
    },
    now,
  )
  const created = (await loadChannels(platform)).find((channel) => channel.publicId === publicId)
  if (!created) throw new Error("default channel missing after create")
  log(`created channel ${publicId}`)
  return created
}

/** Tax categories/rates used by the seeded product and shipment; idempotent per country preset. */
export async function ensureTax(platform: Platform, now: number): Promise<void> {
  const preset = await applyTaxPreset(platform, SEED.country, now)
  if (preset.statements.length > 0) await platform.atomic(preset.statements)
}

/** One flat-rate shipping method, skipped when the fixed public id already exists. */
export async function ensureShippingMethod(ctx: Ctx, log: (line: string) => void): Promise<string> {
  const methods = await loadShippingMethods(ctx.platform)
  if (methods.some((method) => method.publicId === SEED.shippingPublicId)) {
    return SEED.shippingPublicId
  }
  const { publicId } = await createShippingMethod(ctx, {
    publicId: SEED.shippingPublicId,
    name: SEED.shippingName,
    calculatorCode: "flat",
    calculatorArgs: { amount: SEED.shippingPrice },
    taxCategoryCode: "standard",
  })
  log(`created shipping method ${publicId}`)
  return publicId
}
