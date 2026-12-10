import { orders } from "@openmers/db"
import { sql } from "drizzle-orm"
import { type Platform, sqlStatement } from "../../../platform"
import { allowAllScope, type CompiledScope, withScope } from "../../auth"
import { getPricesQuery, resolvePrice } from "../../pricing"
import { type Address, loadTaxConfig, splitGrossNet, taxLine, taxZone } from "../../tax"
import type { OrderState } from "../types"
import type { AmendmentEdit, AmendmentInput, AmendmentLine, AmendmentVariant } from "./types"

export type LoadAmendmentInput = {
  orderPublicId: string
  channelId: number
  now: number
  edits: readonly AmendmentEdit[]
  /** Admin record-level policy; absent means unrestricted. */
  scope?: CompiledScope
}

const asRecord = (value: unknown): Record<string, unknown> | null => {
  if (value == null) return null
  if (typeof value === "string") return JSON.parse(value) as Record<string, unknown>
  return value as Record<string, unknown>
}

function addressOf(value: unknown): Address | null {
  const raw = asRecord(value)
  if (!raw || typeof raw.country !== "string") return null
  return { country: raw.country, region: typeof raw.region === "string" ? raw.region : null }
}

const uniqueAddIds = (edits: readonly AmendmentEdit[]): string[] => [
  ...new Set(edits.flatMap((edit) => (edit.kind === "add" ? [edit.variantId] : []))),
]

/**
 * Reads everything the pure amendment needs for one channel-scoped order: state, address and price
 * inclusion, the lines with shipped quantity and tax, and current prices for the `add` variants.
 * A missing or out-of-scope order is `null`; an unpriced variant is left out (the builder blocks it).
 */
export async function loadAmendmentInput(
  platform: Pick<Platform, "db" | "batch">,
  input: LoadAmendmentInput,
): Promise<AmendmentInput | null> {
  const where = withScope(input.scope ?? allowAllScope(), {
    table: orders,
    where: sql`"orders"."public_id" = ${input.orderPublicId} AND "orders"."channel_id" = ${input.channelId}`,
  }).where

  const [orderRows = [], lineRows = []] = await platform.batch([
    sqlStatement(sql`SELECT "orders"."id", "orders"."state", "orders"."currency", "orders"."lang",
        "orders"."shipping_address", "orders"."updated_at",
        "channels"."prices_include_tax", "channels"."default_tax_zone_id"
      FROM "orders" JOIN "channels" ON "channels"."id" = "orders"."channel_id"
      WHERE ${where ?? sql`1 = 1`}`),
    sqlStatement(sql`SELECT l."public_id", l."quantity", l."unit_price_net", l."unit_price_gross",
        l."name", l."sku", v."public_id" AS "variant_public_id", v."unit_factor",
        coalesce((SELECT sum(fl."quantity") FROM "fulfillment_lines" fl
          JOIN "fulfillments" f ON f."id" = fl."fulfillment_id"
          WHERE fl."order_line_id" = l."id" AND f."state" IN ('shipped', 'delivered')), 0)
          AS "shipped_quantity",
        coalesce((SELECT sum(t."rate_bp") FROM "order_tax_lines" t
          WHERE t."order_line_id" = l."id"), 0) AS "tax_rate_bp",
        coalesce((SELECT sum(t."amount") FROM "order_tax_lines" t
          WHERE t."order_line_id" = l."id"), 0) AS "tax_amount"
      FROM "order_lines" l
      JOIN "product_variants" v ON v."id" = l."variant_id"
      JOIN "orders" ON "orders"."id" = l."order_id"
      WHERE ${where ?? sql`1 = 1`}
      ORDER BY l."id"`),
  ])
  const order = orderRows[0]
  if (!order) return null

  const includesTax = Number(order.prices_include_tax) === 1
  const address = addressOf(order.shipping_address)
  const lines: AmendmentLine[] = lineRows.map((row) => ({
    lineId: String(row.public_id),
    variantId: String(row.variant_public_id),
    name: String(row.name),
    sku: row.sku == null ? null : String(row.sku),
    quantity: Number(row.quantity),
    shippedQuantity: Number(row.shipped_quantity),
    unitPriceNet: Number(row.unit_price_net),
    unitPriceGross: Number(row.unit_price_gross),
    taxRateBp: Number(row.tax_rate_bp),
    taxAmount: Number(row.tax_amount),
    includesTax,
    unitFactor: Number(row.unit_factor) || 1,
  }))

  return {
    state: String(order.state) as OrderState,
    currency: String(order.currency),
    version: Number(order.updated_at),
    lines,
    variants: await addedVariants(platform, {
      channelId: input.channelId,
      lang: String(order.lang),
      currency: String(order.currency),
      now: input.now,
      includesTax,
      address,
      defaultTaxZoneId:
        order.default_tax_zone_id == null ? null : Number(order.default_tax_zone_id),
      variantIds: uniqueAddIds(input.edits),
    }),
    edits: input.edits,
  }
}

type AddedVariantsInput = {
  channelId: number
  lang: string
  currency: string
  now: number
  includesTax: boolean
  address: Address | null
  defaultTaxZoneId: number | null
  variantIds: readonly string[]
}

async function addedVariants(
  platform: Pick<Platform, "db" | "batch">,
  input: AddedVariantsInput,
): Promise<AmendmentVariant[]> {
  if (input.variantIds.length === 0) return []
  const ids = sql.join(
    input.variantIds.map((id) => sql`${id}`),
    sql`, `,
  )
  const [variantRows = []] = await platform.batch([
    sqlStatement(sql`SELECT v."public_id", v."sku", v."unit_factor", v."tax_category_id",
        coalesce((SELECT t."name" FROM "product_translations" t
          WHERE t."product_id" = v."product_id"
            AND (t."channel_id" IS NULL OR t."channel_id" = ${input.channelId})
          ORDER BY t."lang" = ${input.lang} DESC, t."id" LIMIT 1), v."sku") AS "name"
      FROM "product_variants" v
      WHERE v."public_id" IN (${ids}) AND v."deleted_at" IS NULL`),
  ])
  const priceRows = await getPricesQuery(platform.db, input.channelId, {
    variantPublicIds: [...input.variantIds],
  })
  const tax = await loadTaxConfig(platform)
  const zoneId = taxZone({
    zones: tax.zones,
    address: input.address,
    channelDefaultZoneId: input.defaultTaxZoneId,
  })

  const out: AmendmentVariant[] = []
  for (const row of variantRows) {
    const variantId = String(row.public_id)
    const price = resolvePrice({
      candidates: priceRows.filter((candidate) => candidate.variant === variantId),
      quantity: 1,
      currency: input.currency,
      now: input.now,
    })
    if (!price.ok) continue
    const rateBp = taxLine({
      rates: tax.rates,
      zoneId,
      taxCategoryId: Number(row.tax_category_id),
    }).reduce((sum, rate) => sum + rate.rateBp, 0)
    const split = splitGrossNet({
      amount: price.price.amount,
      rateBp,
      includesTax: input.includesTax,
    })
    out.push({
      variantId,
      name: String(row.name),
      sku: row.sku == null ? null : String(row.sku),
      unitPriceNet: split.net,
      unitPriceGross: split.gross,
      taxRateBp: rateBp,
      includesTax: input.includesTax,
      unitFactor: Number(row.unit_factor) || 1,
    })
  }
  return out
}
