import { priceLists, prices } from "@openmers/db"
import { and, eq, type SQL, sql } from "drizzle-orm"
import { type AtomicStatement, affected, guardedInsertStatement } from "../../../platform"
import { auditStatement } from "../../audit"
import { reindexForVariantStatement } from "../../catalog/products/reindexForVariant"
import { variantExistsGuard, variantIdByPublicId } from "../../catalog/products/statements"
import { auditActorOf } from "../../catalog/products/types"
import { findPriceList, priceListGuard, priceListIdByPublicId } from "../priceLists/statements"
import { isMoney, type PricingCtx, PricingError } from "../types"
import {
  buildSyncStatements,
  loadAssignments,
  loadSyncCandidates,
  type SyncPriceItem,
  syncApplies,
} from "./syncPrices"

/** Maximum entries per request (same as `BULK_MAX_RECORDS` in the contract). */
export const SET_PRICES_MAX = 500

export type SetPriceItem = {
  variantPublicId: string
  /** Quantity tier; default 1. */
  minQty?: number
  /** Integer in minor units; the currency is written from the list (not taken from the client). */
  amount: number
  compareAtAmount?: number | null
}

export type SetPriceResult =
  | { ok: true; index: number; value: { variantPublicId: string; minQty: number } }
  | { ok: false; index: number; code: "INVALID_INPUT" | "NOT_FOUND"; message: string }

function invalidReason(item: SetPriceItem, minQty: number): string | undefined {
  if (!Number.isSafeInteger(minQty) || minQty < 1) return "min_qty must be an integer of at least 1"
  if (!isMoney(item.amount)) return "amount must be a non-negative integer (minor units)"
  if (item.compareAtAmount != null && !isMoney(item.compareAtAmount)) {
    return "compare-at amount must be a non-negative integer"
  }
  return undefined
}

/**
 * `prices.setMany` (03-fiyat §7): list + variant + tier → amount upsert, in one `atomic()`.
 * Idempotent (the same payload twice = the same rows). Per-entry result: an invalid entry is not written
 * (`INVALID_INPUT`), a missing variant returns 0 rows (`NOT_FOUND`), the rest are written.
 * If the list is the channel's default list, a `reindex` job for each variant's product is in the same batch;
 * after the write the `pl:<public_id>` tag is purged (03-fiyat §5).
 * When the channel has opted in with `sync_prices` and the written list is its default, each item is also
 * copied to the default list of every other channel with the same currency where the variant is assigned.
 */
export async function setPrices(
  ctx: PricingCtx,
  input: { priceListPublicId: string; items: readonly SetPriceItem[] },
): Promise<SetPriceResult[]> {
  const { items } = input
  if (items.length === 0 || items.length > SET_PRICES_MAX) {
    throw new PricingError("INVALID_INPUT", `entry count must be between 1 and ${SET_PRICES_MAX}`)
  }
  const p = ctx.platform
  const channelId = ctx.channel.id
  const listId = priceListIdByPublicId(input.priceListPublicId, channelId)
  const listGuard = priceListGuard(input.priceListPublicId, channelId)
  const isDefault = sql`EXISTS (SELECT 1 FROM "channels" WHERE "default_price_list_id" = ${listId})`

  const results: SetPriceResult[] = new Array(items.length)
  const written: { index: number; stmt: number }[] = []
  const stmts: AtomicStatement[] = []
  const seen = new Set<string>()
  items.forEach((item, index) => {
    const minQty = item.minQty ?? 1
    const reason = invalidReason(item, minQty)
    const key = `${item.variantPublicId}\u0000${minQty}`
    if (reason || seen.has(key)) {
      const message = reason ?? "duplicate variant and tier in payload"
      results[index] = { ok: false, index, code: "INVALID_INPUT", message }
      return
    }
    seen.add(key)
    const variantId = variantIdByPublicId(item.variantPublicId)
    const guard = and(listGuard, variantExistsGuard(item.variantPublicId)) as SQL
    const upsert = guardedInsertStatement(
      prices,
      {
        priceListId: listId,
        variantId,
        minQty,
        amount: item.amount,
        compareAtAmount: item.compareAtAmount ?? null,
        currency: sql`SELECT ${priceLists.currency} FROM ${priceLists} WHERE ${priceLists.id} = ${listId}`,
        createdAt: ctx.now,
        updatedAt: ctx.now,
      },
      guard,
    )
    written.push({ index, stmt: stmts.length })
    stmts.push({
      ...upsert,
      sql: `${upsert.sql} on conflict ("price_list_id", "variant_id", "min_qty") do update set
        "amount" = excluded."amount", "compare_at_amount" = excluded."compare_at_amount",
        "updated_at" = excluded."updated_at"`,
    })
    stmts.push(
      reindexForVariantStatement(variantId, ctx.now, and(guard, isDefault) as SQL, ctx.requestId),
    )
  })
  if (written.length === 0) return results

  const auditIndex = stmts.length
  stmts.push(
    auditStatement(
      p.db,
      {
        actor: auditActorOf(ctx),
        action: "prices:write",
        entityType: "price_list",
        entityPublicId: input.priceListPublicId,
        channelId,
        after: { publicId: input.priceListPublicId, items: written.length },
        requestId: ctx.requestId,
      },
      ctx.now,
      listGuard,
    ),
  )

  const purgeTags = [`pl:${input.priceListPublicId}`]
  const sourceRow = (
    await p.db
      .select({ id: priceLists.id, publicId: priceLists.publicId, currency: priceLists.currency })
      .from(priceLists)
      .where(
        and(eq(priceLists.publicId, input.priceListPublicId), eq(priceLists.channelId, channelId)),
      )
      .limit(1)
  )[0]
  if (
    sourceRow &&
    syncApplies({
      syncEnabled: ctx.channel.syncPrices,
      actingDefaultListId: ctx.channel.defaultPriceListId,
      sourceListId: sourceRow.id,
    })
  ) {
    const candidates = await loadSyncCandidates(p.db, {
      actingChannelId: channelId,
      currency: sourceRow.currency,
    })
    if (candidates.length > 0) {
      const syncItems: SyncPriceItem[] = written.map(({ index }) => {
        const item = items[index] as SetPriceItem
        return {
          variantPublicId: item.variantPublicId,
          minQty: item.minQty ?? 1,
          amount: item.amount,
          compareAtAmount: item.compareAtAmount ?? null,
        }
      })
      const assignments = await loadAssignments(
        p.db,
        syncItems.map((item) => item.variantPublicId),
        candidates.map((candidate) => candidate.channelId),
      )
      const sync = buildSyncStatements({
        db: p.db,
        source: sourceRow,
        candidates,
        items: syncItems,
        assignments,
        actor: auditActorOf(ctx),
        now: ctx.now,
        requestId: ctx.requestId,
      })
      stmts.push(...sync.statements)
      purgeTags.push(...sync.purgeTags)
    }
  }

  const result = await p.atomic(stmts)
  // The audit row is only written if the list exists: otherwise every entry is 0 rows and the list is `NOT_FOUND`.
  if (!affected(result, auditIndex)) await findPriceList(p.db, input.priceListPublicId, channelId)

  for (const { index, stmt } of written) {
    const item = items[index] as SetPriceItem
    const minQty = item.minQty ?? 1
    results[index] = affected(result, stmt)
      ? { ok: true, index, value: { variantPublicId: item.variantPublicId, minQty } }
      : { ok: false, index, code: "NOT_FOUND", message: "variant not found" }
  }
  await p.purge(purgeTags)
  return results
}
