import {
  optionValues,
  optionValueTranslations,
  productOptions,
  productTranslations,
  productVariants,
  statsDailyProducts,
  variantOptionValues,
} from "@openmers/db"
import { and, eq, gte, inArray, lte, sql } from "drizzle-orm"
import { inChunks, type Platform } from "../../../platform"
import { validateRange } from "./range"
import {
  ReportAdminError,
  type ReportRangeInput,
  type TopProductItem,
  type TopProducts,
  type TopProductsCurrency,
} from "./types"

const MAX_LIMIT = 50

type AggregateRow = {
  currency: string
  variantId: number
  quantity: number
  netAmount: number
  refundedQuantity: number
}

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

async function loadAggregates(
  p: Pick<Platform, "db">,
  channelId: number,
  from: string,
  to: string,
): Promise<AggregateRow[]> {
  return p.db
    .select({
      currency: statsDailyProducts.currency,
      variantId: statsDailyProducts.variantId,
      quantity: sql<number>`coalesce(sum(${statsDailyProducts.quantity}), 0)`,
      netAmount: sql<number>`coalesce(sum(${statsDailyProducts.netAmount}), 0)`,
      refundedQuantity: sql<number>`coalesce(sum(${statsDailyProducts.refundedQuantity}), 0)`,
    })
    .from(statsDailyProducts)
    .where(
      and(
        eq(statsDailyProducts.channelId, channelId),
        gte(statsDailyProducts.day, from),
        lte(statsDailyProducts.day, to),
      ),
    )
    .groupBy(statsDailyProducts.currency, statsDailyProducts.variantId)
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

/**
 * Top variants by net amount, grouped per currency (never summed across currencies). Variants whose
 * product/variant row cannot be resolved stay in the list with null public identity rather than an
 * internal integer id.
 */
export async function reportTopProducts(
  p: Pick<Platform, "db">,
  channelId: number,
  input: ReportRangeInput & { limit: number; lang: string },
): Promise<TopProducts> {
  const range = validateRange(input)
  if (!Number.isSafeInteger(input.limit) || input.limit < 1 || input.limit > MAX_LIMIT) {
    throw new ReportAdminError(`limit must be between 1 and ${MAX_LIMIT}`)
  }

  const rows = await loadAggregates(p, channelId, range.from, range.to)
  const variantIds = [...new Set(rows.map((row) => Number(row.variantId)))]
  const [variants, combos] = await Promise.all([
    loadVariants(p, variantIds),
    loadCombos(p, variantIds),
  ])
  const productIds = [...new Set([...variants.values()].map((row) => Number(row.productId)))]
  const names = await loadProductNames(p, productIds, channelId)

  const byCurrency = new Map<string, TopProductItem[]>()
  for (const row of rows) {
    const variant = variants.get(Number(row.variantId))
    const productId = variant ? Number(variant.productId) : null
    const item: TopProductItem = {
      variantPublicId: variant?.publicId ?? null,
      productName: productId === null ? "" : pickName(names.get(productId), input.lang),
      variantName: variantName(combos.get(Number(row.variantId)), input.lang),
      sku: variant?.sku ?? null,
      quantity: Number(row.quantity),
      netAmount: Number(row.netAmount),
      refundedQuantity: Number(row.refundedQuantity),
    }
    const list = byCurrency.get(row.currency) ?? []
    list.push(item)
    byCurrency.set(row.currency, list)
  }

  const currencies: TopProductsCurrency[] = [...byCurrency.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([currency, items]) => ({
      currency,
      items: items.sort((a, b) => b.netAmount - a.netAmount).slice(0, input.limit),
    }))
  return { from: range.from, to: range.to, currencies }
}
