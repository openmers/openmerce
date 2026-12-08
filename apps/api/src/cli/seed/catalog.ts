import {
  adjustStock,
  type Ctx,
  createLocation,
  createPriceList,
  createProduct,
  getProduct,
  getStockLevels,
  linkLocationToChannel,
  listLocations,
  listPriceLists,
  setPrices,
} from "@openmers/core"
import { SEED } from "./constants"

export type SeededCatalog = { variantPublicId: string; priceListPublicId: string }

/** Product + variant + stock + base price, each looked up by a fixed id/SKU before writing. */
export async function ensureCatalog(ctx: Ctx, log: (line: string) => void): Promise<SeededCatalog> {
  let product = await getProduct(ctx, SEED.productPublicId)
  if (!product) {
    const created = await createProduct(ctx, {
      publicId: SEED.productPublicId,
      status: "active",
      translations: [
        { lang: ctx.channel.defaultLang, name: SEED.productName, slug: SEED.productSlug },
      ],
      variants: [{ sku: SEED.productSku, taxCategoryCode: "standard" }],
    })
    product = await getProduct(ctx, created.publicId)
    log(`created product ${created.publicId}`)
  }
  const variant = product?.variants[0]
  if (!variant) throw new Error("seeded product has no variant")

  const locationPublicId = await ensureLocation(ctx, log)
  const levels = await getStockLevels(ctx, variant.publicId)
  const stocked = levels.some((level) => level.location === locationPublicId && level.onHand > 0)
  if (!stocked) {
    await adjustStock(ctx, {
      variantPublicId: variant.publicId,
      locationPublicId,
      delta: SEED.stock,
    })
    log(`stocked ${SEED.stock} units`)
  }

  const priceListPublicId = await ensurePriceList(ctx, log)
  await setPrices(ctx, {
    priceListPublicId,
    items: [{ variantPublicId: variant.publicId, amount: SEED.productPrice }],
  })
  return { variantPublicId: variant.publicId, priceListPublicId }
}

async function ensureLocation(ctx: Ctx, log: (line: string) => void): Promise<string> {
  const locations = await listLocations(ctx)
  let locationPublicId = locations.find((item) => item.name === SEED.locationName)?.publicId
  if (!locationPublicId) {
    const created = await createLocation(ctx, {
      name: SEED.locationName,
      countryCode: SEED.country,
    })
    locationPublicId = created.publicId
    log(`created stock location ${created.publicId}`)
  }
  await linkLocationToChannel(ctx, { locationPublicId, priority: 0 })
  return locationPublicId
}

async function ensurePriceList(ctx: Ctx, log: (line: string) => void): Promise<string> {
  const lists = await listPriceLists(ctx)
  const existing = lists.find(
    (item) => item.type === "base" && item.currency === ctx.channel.defaultCurrency,
  )
  if (existing) return existing.publicId
  const created = await createPriceList(ctx, {
    name: SEED.priceListName,
    currency: ctx.channel.defaultCurrency,
    type: "base",
    includesTax: false,
  })
  log(`created price list ${created.publicId}`)
  return created.publicId
}
