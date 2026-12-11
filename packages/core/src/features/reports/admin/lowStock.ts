import {
  channelStockLocations,
  optionValues,
  optionValueTranslations,
  productOptions,
  productTranslations,
  productVariants,
  stockLevels,
  variantOptionValues,
} from "@openmers/db"
import { and, eq, inArray, isNull, sql } from "drizzle-orm"
import { inChunks, type Platform } from "../../../platform"
import { type LowStock, type LowStockItem, ReportAdminError } from "./types"

const MAX_THRESHOLD = 10_000
const MAX_LIMIT = 100

type VariantRow = { id: number; publicId: string; sku: string; productId: number }
type NameRow = { productId: number; lang: string; channelId: number | null; name: string }
type ComboRow = {
  variantId: number
  optionId: number
  optionPosition: number
  valueCode: string
  lang: string | null
  name: string | null
}

/**
 * Channel available stock per tracked variant: `on_hand − reserved − safety` over the channel's
 * linked warehouses, the same sellable rule the stock model uses. Only variants with a level row
 * in one of those warehouses ("tracked") are considered, and a deleted or bundle variant is left
 * out. The schema has no per-variant low-stock column, so the caller's threshold is used.
 */
async function loadLowStockRows(
  p: Pick<Platform, "db">,
  channelId: number,
  threshold: number,
  limit: number,
): Promise<{ variantId: number; available: number }[]> {
  const available = sql<number>`coalesce(sum(${stockLevels.onHand} - ${stockLevels.reserved} - ${stockLevels.safety}), 0)`
  return p.db
    .select({ variantId: stockLevels.variantId, available })
    .from(stockLevels)
    .innerJoin(
      channelStockLocations,
      and(
        eq(channelStockLocations.locationId, stockLevels.locationId),
        eq(channelStockLocations.channelId, channelId),
      ),
    )
    .innerJoin(
      productVariants,
      and(eq(productVariants.id, stockLevels.variantId), isNull(productVariants.deletedAt)),
    )
    .groupBy(stockLevels.variantId)
    .having(sql`${available} <= ${threshold}`)
    .orderBy(sql`${available} asc`, stockLevels.variantId)
    .limit(limit)
}

async function loadVariants(
  p: Pick<Platform, "db">,
  variantIds: number[],
): Promise<Map<number, VariantRow>> {
  if (variantIds.length === 0) return new Map()
  const rows = await inChunks(variantIds, (chunk) =>
    p.db
      .select({
        id: productVariants.id,
        publicId: productVariants.publicId,
        sku: productVariants.sku,
        productId: productVariants.productId,
      })
      .from(productVariants)
      .where(inArray(productVariants.id, chunk)),
  )
  return new Map(rows.map((row) => [Number(row.id), row]))
}

async function loadProductNames(
  p: Pick<Platform, "db">,
  productIds: number[],
  channelId: number,
): Promise<Map<number, NameRow[]>> {
  if (productIds.length === 0) return new Map()
  const rows = await inChunks(productIds, (chunk) =>
    p.db
      .select({
        productId: productTranslations.productId,
        lang: productTranslations.lang,
        channelId: productTranslations.channelId,
        name: productTranslations.name,
      })
      .from(productTranslations)
      .where(
        and(
          inArray(productTranslations.productId, chunk),
          sql`(${productTranslations.channelId} IS NULL OR ${productTranslations.channelId} = ${channelId})`,
        ),
      ),
  )
  const grouped = new Map<number, NameRow[]>()
  for (const row of rows) {
    const list = grouped.get(Number(row.productId)) ?? []
    list.push({ ...row, channelId: row.channelId == null ? null : Number(row.channelId) })
    grouped.set(Number(row.productId), list)
  }
  return grouped
}

async function loadCombos(
  p: Pick<Platform, "db">,
  variantIds: number[],
): Promise<Map<number, ComboRow[]>> {
  if (variantIds.length === 0) return new Map()
  const rows = await inChunks(variantIds, (chunk) =>
    p.db
      .select({
        variantId: variantOptionValues.variantId,
        optionId: productOptions.id,
        optionPosition: productOptions.position,
        valueCode: optionValues.code,
        lang: optionValueTranslations.lang,
        name: optionValueTranslations.name,
      })
      .from(variantOptionValues)
      .innerJoin(productOptions, eq(productOptions.id, variantOptionValues.optionId))
      .innerJoin(optionValues, eq(optionValues.id, variantOptionValues.optionValueId))
      .leftJoin(optionValueTranslations, eq(optionValueTranslations.optionValueId, optionValues.id))
      .where(inArray(variantOptionValues.variantId, chunk)),
  )
  const grouped = new Map<number, ComboRow[]>()
  for (const row of rows) {
    const list = grouped.get(Number(row.variantId)) ?? []
    list.push({
      ...row,
      variantId: Number(row.variantId),
      optionId: Number(row.optionId),
      optionPosition: Number(row.optionPosition),
    })
    grouped.set(Number(row.variantId), list)
  }
  return grouped
}

function pickName(names: NameRow[] | undefined, lang: string): string {
  if (!names || names.length === 0) return ""
  const score = (row: NameRow) => (row.lang === lang ? 0 : 2) + (row.channelId == null ? 1 : 0)
  return [...names].sort((a, b) => score(a) - score(b))[0]?.name ?? ""
}

function variantName(rows: ComboRow[] | undefined, lang: string): string {
  if (!rows || rows.length === 0) return ""
  const byOption = new Map<number, ComboRow[]>()
  for (const row of rows) {
    const list = byOption.get(row.optionId) ?? []
    list.push(row)
    byOption.set(row.optionId, list)
  }
  return [...byOption.values()]
    .sort((a, b) => (a[0]?.optionPosition ?? 0) - (b[0]?.optionPosition ?? 0))
    .map(
      (list) =>
        list.find((row) => row.lang === lang && row.name)?.name ??
        list[0]?.name ??
        list[0]?.valueCode ??
        "",
    )
    .filter((name) => name !== "")
    .join(" / ")
}

/** Low-stock report for one channel; variants are ranked by available stock, lowest first. */
export async function reportLowStock(
  p: Pick<Platform, "db">,
  channelId: number,
  input: { threshold: number; limit: number; lang: string },
): Promise<LowStock> {
  if (
    !Number.isSafeInteger(input.threshold) ||
    input.threshold < 0 ||
    input.threshold > MAX_THRESHOLD
  ) {
    throw new ReportAdminError(`threshold must be between 0 and ${MAX_THRESHOLD}`)
  }
  if (!Number.isSafeInteger(input.limit) || input.limit < 1 || input.limit > MAX_LIMIT) {
    throw new ReportAdminError(`limit must be between 1 and ${MAX_LIMIT}`)
  }

  const rows = await loadLowStockRows(p, channelId, input.threshold, input.limit)
  const variantIds = [...new Set(rows.map((row) => Number(row.variantId)))]
  const [variants, combos] = await Promise.all([
    loadVariants(p, variantIds),
    loadCombos(p, variantIds),
  ])
  const productIds = [...new Set([...variants.values()].map((row) => Number(row.productId)))]
  const names = await loadProductNames(p, productIds, channelId)

  const items: LowStockItem[] = []
  for (const row of rows) {
    const variant = variants.get(Number(row.variantId))
    if (!variant) continue
    const productId = Number(variant.productId)
    items.push({
      variantPublicId: variant.publicId,
      productName: pickName(names.get(productId), input.lang),
      variantName: variantName(combos.get(Number(row.variantId)), input.lang),
      sku: variant.sku,
      available: Number(row.available),
    })
  }
  return { threshold: input.threshold, items }
}
