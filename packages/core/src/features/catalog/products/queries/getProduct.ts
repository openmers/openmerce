import {
  channels,
  optionValues,
  optionValueTranslations,
  productChannels,
  productOptions,
  productOptionTranslations,
  products,
  productTranslations,
  productVariants,
  taxCategories,
  variantChannels,
  variantOptionValues,
} from "@openmers/db"
import { and, eq, inArray, isNull } from "drizzle-orm"
import { inChunks } from "../../../../platform"
import { allowAllScope, type CompiledScope, withScope } from "../../../auth"
import type { CatalogCtx, ProductStatus } from "../types"
import {
  loadProductFacetValues,
  loadVariantFacetValues,
  type ProductFacetValueDetail,
} from "./facetValues"

export type ProductTranslationDetail = {
  lang: string
  name: string
  slug: string
  description: string | null
  seoTitle: string | null
  seoDescription: string | null
}

export type ProductOptionDetail = {
  code: string
  position: number
  name: string
  values: Array<{ code: string; position: number; name: string }>
}

export type { ProductFacetValueDetail }

export type ProductVariantDetail = {
  publicId: string
  sku: string
  barcode: string | null
  taxCategoryCode: string
  weight: number | null
  length: number | null
  width: number | null
  height: number | null
  trackInventory: boolean
  allowBackorder: boolean
  backorderFloor: number | null
  minOrderQty: number | null
  orderMultiple: number | null
  fulfillmentType: "physical" | "digital"
  leadTimeDays: number | null
  version: number
  optionValues: Array<{ option: string; value: string }>
  facetValues: ProductFacetValueDetail[]
  channels: string[]
}

export type ProductDetail = {
  publicId: string
  version: number
  status: ProductStatus
  robots: string | null
  personalization: Record<string, unknown> | null
  withdrawalExemptKind: string | null
  customFields: Record<string, unknown> | null
  metadata: Record<string, unknown> | null
  privateMetadata: Record<string, unknown> | null
  createdAt: number
  updatedAt: number
  translations: ProductTranslationDetail[]
  options: ProductOptionDetail[]
  variants: ProductVariantDetail[]
  facetValues: ProductFacetValueDetail[]
  channels: string[]
}

/** Name in the requested language; otherwise the first translation, otherwise the code (admin normalized read). */
function pickName(rows: ReadonlyArray<{ lang: string; name: string }>, lang: string, code: string) {
  return rows.find((row) => row.lang === lang)?.name ?? rows[0]?.name ?? code
}

/** Normalized read for admin: product + translations + options + variants from the write tables. */
export async function getProduct(
  ctx: Pick<CatalogCtx, "platform" | "lang">,
  publicId: string,
  scope?: CompiledScope,
): Promise<ProductDetail | null> {
  const db = ctx.platform.db
  const where = withScope(scope ?? allowAllScope(), {
    table: products,
    where: and(eq(products.publicId, publicId), isNull(products.deletedAt)),
  }).where
  const row = (await db.select().from(products).where(where).limit(1))[0]
  if (!row) return null

  const translations = await db
    .select()
    .from(productTranslations)
    .where(eq(productTranslations.productId, row.id))
    .orderBy(productTranslations.lang)
  const options = await db
    .select()
    .from(productOptions)
    .where(eq(productOptions.productId, row.id))
    .orderBy(productOptions.position)
  const optionIds = options.map((option) => option.id)
  const values = await inChunks(optionIds, (chunk) =>
    db
      .select()
      .from(optionValues)
      .where(inArray(optionValues.optionId, chunk))
      .orderBy(optionValues.position),
  )
  const valueIds = values.map((value) => value.id)
  const optionNames = await inChunks(optionIds, (chunk) =>
    db
      .select()
      .from(productOptionTranslations)
      .where(inArray(productOptionTranslations.optionId, chunk)),
  )
  const valueNames = await inChunks(valueIds, (chunk) =>
    db
      .select()
      .from(optionValueTranslations)
      .where(inArray(optionValueTranslations.optionValueId, chunk)),
  )
  const variants = await db
    .select()
    .from(productVariants)
    .where(and(eq(productVariants.productId, row.id), isNull(productVariants.deletedAt)))
    .orderBy(productVariants.id)
  const variantIds = variants.map((variant) => variant.id)

  const combos = await inChunks(variantIds, (chunk) =>
    db
      .select({
        variantId: variantOptionValues.variantId,
        option: productOptions.code,
        value: optionValues.code,
      })
      .from(variantOptionValues)
      .innerJoin(productOptions, eq(productOptions.id, variantOptionValues.optionId))
      .innerJoin(optionValues, eq(optionValues.id, variantOptionValues.optionValueId))
      .where(inArray(variantOptionValues.variantId, chunk)),
  )
  const productChannelRows = await db
    .select({ publicId: channels.publicId })
    .from(productChannels)
    .innerJoin(channels, eq(channels.id, productChannels.channelId))
    .where(eq(productChannels.productId, row.id))
    .orderBy(channels.id)
  const [productFacetRows, variantFacetRows] = await Promise.all([
    loadProductFacetValues(db, row.id),
    loadVariantFacetValues(db, variantIds),
  ])
  const variantChannelRows = await inChunks(variantIds, (chunk) =>
    db
      .select({ variantId: variantChannels.variantId, publicId: channels.publicId })
      .from(variantChannels)
      .innerJoin(channels, eq(channels.id, variantChannels.channelId))
      .where(inArray(variantChannels.variantId, chunk))
      .orderBy(channels.id),
  )
  const taxIds = [...new Set(variants.map((variant) => variant.taxCategoryId))]
  const taxRows = await inChunks(taxIds, (chunk) =>
    db
      .select({ id: taxCategories.id, code: taxCategories.code })
      .from(taxCategories)
      .where(inArray(taxCategories.id, chunk)),
  )
  const taxCode = new Map(taxRows.map((tax) => [tax.id, tax.code]))

  return {
    publicId: row.publicId,
    version: row.version,
    status: row.status,
    robots: row.robots,
    personalization: row.personalization ?? null,
    withdrawalExemptKind: row.withdrawalExemptKind,
    customFields: row.customFields ?? null,
    metadata: row.metadata ?? null,
    privateMetadata: row.privateMetadata ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    translations: translations.map((t) => ({
      lang: t.lang,
      name: t.name,
      slug: t.slug,
      description: t.description,
      seoTitle: t.seoTitle,
      seoDescription: t.seoDescription,
    })),
    options: options.map((option) => ({
      code: option.code,
      position: option.position,
      name: pickName(
        optionNames.filter((t) => t.optionId === option.id),
        ctx.lang,
        option.code,
      ),
      values: values
        .filter((value) => value.optionId === option.id)
        .map((value) => ({
          code: value.code,
          position: value.position,
          name: pickName(
            valueNames.filter((t) => t.optionValueId === value.id),
            ctx.lang,
            value.code,
          ),
        })),
    })),
    variants: variants.map((variant) => ({
      publicId: variant.publicId,
      sku: variant.sku,
      barcode: variant.barcode,
      taxCategoryCode: taxCode.get(variant.taxCategoryId) ?? "",
      weight: variant.weight,
      length: variant.length,
      width: variant.width,
      height: variant.height,
      trackInventory: variant.trackInventory,
      allowBackorder: variant.allowBackorder,
      backorderFloor: variant.backorderFloor,
      minOrderQty: variant.minOrderQty,
      orderMultiple: variant.orderMultiple,
      fulfillmentType: variant.fulfillmentType,
      leadTimeDays: variant.leadTimeDays,
      version: variant.version,
      optionValues: combos
        .filter((combo) => combo.variantId === variant.id)
        .map((combo) => ({ option: combo.option, value: combo.value })),
      facetValues: variantFacetRows.get(variant.id) ?? [],
      channels: variantChannelRows
        .filter((channel) => channel.variantId === variant.id)
        .map((channel) => channel.publicId),
    })),
    facetValues: productFacetRows,
    channels: productChannelRows.map((channel) => channel.publicId),
  }
}
