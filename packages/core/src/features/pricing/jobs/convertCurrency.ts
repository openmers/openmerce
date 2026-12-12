import { priceLists, prices } from "@openmers/db"
import { eq, sql } from "drizzle-orm"
import type { JobContext } from "../../../jobs/types"
import {
  type AtomicStatement,
  affected,
  chunked,
  guardedInsertStatement,
  sqlStatement,
} from "../../../platform"
import { reindexForVariantStatement } from "../../catalog/products/reindexForVariant"
import { convertAmount, type MinorDigits } from "../rates/convertAmount"
import { getRate } from "../rates/rates"
import { PricingError } from "../types"

/** Source price rows read and written per `atomic()`. */
export const CONVERT_CURRENCY_CHUNK = 200

export type ConvertCurrencyInput = {
  /** Target list; its `fx_source_price_list_id` names the source list. */
  priceListPublicId: string
  /** Rate day (`YYYY-MM-DD`, UTC); defaults to the `now` day. */
  day?: string
  /** Chunk size (default 200). */
  chunkSize?: number
  /** Minor unit digits of both currencies (default: each list currency's ISO digits, e.g. JPY 0). */
  minor?: MinorDigits
}

export type ConvertCurrencyResult = {
  /** Source rows visited. */
  read: number
  /** Rows inserted into the target list. */
  written: number
  /** Rows already present in the target list (or lost a concurrent insert). */
  skipped: number
}

/**
 * `fx_rounding` is stored on the list, but `convertAmount` only implements half-up. A `mode` other
 * than `"half-up"` and `step`/`ending` are rejected instead of being silently ignored.
 */
function assertRounding(rule: Record<string, unknown> | null): void {
  if (!rule) return
  const mode = rule.mode
  if (mode !== undefined && mode !== "half-up") {
    throw new PricingError("INVALID_INPUT", `unsupported rounding mode: ${String(mode)}`)
  }
  if (rule.step !== undefined || rule.ending !== undefined) {
    throw new PricingError("INVALID_INPUT", "step/ending rounding is not supported")
  }
}

function dayOf(now: number): string {
  return new Date(now).toISOString().slice(0, 10)
}

/** ISO minor-unit digits of a currency (JPY 0, USD 2, KWD 3), as `formatPrice` reads them. */
function minorDigitsOf(currency: string): number {
  const format = new Intl.NumberFormat("en-US", { style: "currency", currency })
  return format.resolvedOptions().maximumFractionDigits ?? 2
}

const targetListExists = (id: number) =>
  sql`EXISTS (SELECT 1 FROM "price_lists" WHERE "id" = ${id})`

/**
 * Derives the target list's prices from its source list: `getRate` for the day, `convertAmount`
 * (BigInt, half-up) per row, written in chunks with the price write path's fill-only shape.
 *
 * There is no per-row "set manually" marker in `prices`, so the job never trusts a marker: it only
 * fills missing `(variant, min_qty)` rows and never overwrites an existing target price (the insert
 * is guarded by `NOT EXISTS`). A second run therefore writes nothing. A missing rate is a typed
 * `NOT_FOUND` error, never a guess.
 */
export async function convertCurrency(
  ctx: Pick<JobContext, "platform" | "now">,
  input: ConvertCurrencyInput,
): Promise<ConvertCurrencyResult> {
  const { platform: p, now } = ctx
  const chunkSize = input.chunkSize ?? CONVERT_CURRENCY_CHUNK
  if (!Number.isSafeInteger(chunkSize) || chunkSize < 1) {
    throw new RangeError(`chunkSize must be a positive integer: ${chunkSize}`)
  }

  const target = (
    await p.db
      .select({
        id: priceLists.id,
        publicId: priceLists.publicId,
        currency: priceLists.currency,
        status: priceLists.status,
        sourceId: priceLists.fxSourcePriceListId,
        rounding: priceLists.fxRounding,
      })
      .from(priceLists)
      .where(eq(priceLists.publicId, input.priceListPublicId))
      .limit(1)
  )[0]
  if (!target) throw new PricingError("NOT_FOUND", "price list not found")
  if (target.status !== "active")
    throw new PricingError("INVALID_INPUT", "target list is not active")
  if (target.sourceId == null) {
    throw new PricingError("INVALID_INPUT", "source price list is not set")
  }
  assertRounding(target.rounding)

  const source = (
    await p.db
      .select({ id: priceLists.id, currency: priceLists.currency })
      .from(priceLists)
      .where(eq(priceLists.id, target.sourceId))
      .limit(1)
  )[0]
  if (!source) throw new PricingError("NOT_FOUND", "source price list not found")
  if (source.currency === target.currency) {
    throw new PricingError("INVALID_INPUT", "source and target currency are the same")
  }

  const day = input.day ?? dayOf(now)
  const rateE9 = await getRate(p, { day, base: source.currency, quote: target.currency })
  if (rateE9 == null) {
    throw new PricingError(
      "NOT_FOUND",
      `rate not found: ${day} ${source.currency}/${target.currency}`,
    )
  }

  const [defaultRows = []] = await p.batch([
    sqlStatement(sql`SELECT 1 AS "hit" FROM "channels"
      WHERE "default_price_list_id" = ${target.id} LIMIT 1`),
  ])
  const isDefault = defaultRows.length > 0
  const minor = {
    from: input.minor?.from ?? minorDigitsOf(source.currency),
    to: input.minor?.to ?? minorDigitsOf(target.currency),
  }
  const exists = targetListExists(target.id)
  let lastVariantId = 0
  let lastMinQty = 0
  let read = 0
  let written = 0
  let skipped = 0

  for (;;) {
    const [page = []] = await p.batch([
      sqlStatement(sql`SELECT "variant_id", "min_qty", "amount", "compare_at_amount"
        FROM "prices"
        WHERE "price_list_id" = ${source.id}
          AND ("variant_id" > ${lastVariantId}
            OR ("variant_id" = ${lastVariantId} AND "min_qty" > ${lastMinQty}))
        ORDER BY "variant_id", "min_qty" LIMIT ${chunkSize}`),
    ])
    if (page.length === 0) break

    // Existing target rows of this page: only the missing `(variant, min_qty)` pairs are inserted.
    const variantIds = [...new Set(page.map((row) => Number(row.variant_id)))]
    const present = new Set<string>()
    for (const ids of chunked(variantIds)) {
      const [rows = []] = await p.batch([
        sqlStatement(sql`SELECT "variant_id", "min_qty" FROM "prices"
          WHERE "price_list_id" = ${target.id}
            AND "variant_id" IN (${sql.join(
              ids.map((id) => sql`${id}`),
              sql`, `,
            )})`),
      ])
      for (const row of rows) present.add(`${Number(row.variant_id)}:${Number(row.min_qty)}`)
    }

    const stmts: AtomicStatement[] = []
    const insertIndexes: number[] = []
    let pageWritten = 0
    for (const row of page) {
      const variantId = Number(row.variant_id)
      const minQty = Number(row.min_qty)
      lastVariantId = variantId
      lastMinQty = minQty
      read++
      if (present.has(`${variantId}:${minQty}`)) {
        skipped++
        continue
      }
      const amount = convertAmount(Number(row.amount), rateE9, minor)
      const compareAt =
        row.compare_at_amount == null
          ? null
          : convertAmount(Number(row.compare_at_amount), rateE9, minor)
      const guard = sql`${exists} AND NOT EXISTS (SELECT 1 FROM "prices"
        WHERE "price_list_id" = ${target.id} AND "variant_id" = ${variantId}
          AND "min_qty" = ${minQty})`
      const insert = guardedInsertStatement(
        prices,
        {
          priceListId: target.id,
          variantId,
          minQty,
          amount,
          compareAtAmount: compareAt,
          currency: target.currency,
          createdAt: now,
          updatedAt: now,
        },
        guard,
      )
      insertIndexes.push(stmts.length)
      stmts.push({
        ...insert,
        sql: `${insert.sql} on conflict ("price_list_id", "variant_id", "min_qty") do nothing`,
      })
      if (isDefault) {
        stmts.push(reindexForVariantStatement(sql`${variantId}`, now, exists))
      }
      pageWritten++
    }

    if (pageWritten > 0) {
      const result = await p.atomic(stmts)
      const inserted = insertIndexes.filter((i) => affected(result, i)).length
      written += inserted
      skipped += pageWritten - inserted
      if (inserted > 0) await p.purge([`pl:${target.publicId}`])
    }
  }

  return { read, written, skipped }
}
