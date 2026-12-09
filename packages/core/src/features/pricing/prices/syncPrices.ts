import { channels, priceLists, prices, productVariants, variantChannels } from "@openmers/db"
import { and, eq, inArray, ne, type SQL, sql } from "drizzle-orm"
import { type AtomicStatement, type Db, guardedInsertStatement, inChunks } from "../../../platform"
import { type AuditActor, auditStatement } from "../../audit"
import { reindexForVariantStatement } from "../../catalog/products/reindexForVariant"
import { variantExistsGuard, variantIdByPublicId } from "../../catalog/products/statements"

/** The list that was written; its id, public id and currency (currency is copied to every target). */
export type SyncSourceList = { id: number; publicId: string; currency: string }

/** Another channel's default list that qualifies as a copy target (same currency, list present). */
export type SyncChannelCandidate = {
  channelId: number
  priceListId: number
  priceListPublicId: string
}

export type SyncPriceItem = {
  variantPublicId: string
  minQty: number
  amount: number
  compareAtAmount: number | null
}

/**
 * Cross-channel price sync is an explicit, channel-level opt-in: the acting channel's `sync_prices`
 * setting must be on and the written list must be that channel's default list. Only then are the
 * written items copied to the default lists of other channels (same currency, variant assigned there).
 */
export function syncApplies(input: {
  syncEnabled: boolean
  actingDefaultListId: number | null
  sourceListId: number
}): boolean {
  return input.syncEnabled && input.actingDefaultListId === input.sourceListId
}

/** Candidates the variant is actually sold in; currency filtering already happened in the query. */
export function pickTargets(
  candidates: readonly SyncChannelCandidate[],
  assignedChannelIds: ReadonlySet<number>,
): SyncChannelCandidate[] {
  return candidates.filter((candidate) => assignedChannelIds.has(candidate.channelId))
}

/** Default lists of other channels in the same currency (a missing default list is joined out). */
export async function loadSyncCandidates(
  db: Db,
  input: { actingChannelId: number; currency: string },
): Promise<SyncChannelCandidate[]> {
  return db
    .select({
      channelId: channels.id,
      priceListId: priceLists.id,
      priceListPublicId: priceLists.publicId,
    })
    .from(channels)
    .innerJoin(priceLists, eq(priceLists.id, channels.defaultPriceListId))
    .where(and(ne(channels.id, input.actingChannelId), eq(priceLists.currency, input.currency)))
}

/** Which candidate channels each variant is assigned to (`variant_channels`). */
export async function loadAssignments(
  db: Db,
  variantPublicIds: readonly string[],
  channelIds: readonly number[],
): Promise<Map<string, Set<number>>> {
  const allowed = new Set(channelIds)
  const rows = await inChunks(variantPublicIds, (chunk) =>
    db
      .select({ variantPublicId: productVariants.publicId, channelId: variantChannels.channelId })
      .from(variantChannels)
      .innerJoin(productVariants, eq(productVariants.id, variantChannels.variantId))
      .where(inArray(productVariants.publicId, chunk)),
  )
  const out = new Map<string, Set<number>>()
  for (const row of rows) {
    if (!allowed.has(row.channelId)) continue
    const set = out.get(row.variantPublicId) ?? new Set<number>()
    set.add(row.channelId)
    out.set(row.variantPublicId, set)
  }
  return out
}

function targetExistsGuard(target: SyncChannelCandidate, currency: string): SQL {
  return sql`EXISTS (SELECT 1 FROM ${channels} c
    JOIN ${priceLists} pl ON pl."id" = c."default_price_list_id"
    WHERE c."id" = ${target.channelId} AND c."default_price_list_id" = ${target.priceListId}
      AND pl."currency" = ${currency})`
}

function assignmentGuard(variantPublicId: string, channelId: number): SQL {
  return sql`EXISTS (SELECT 1 FROM ${variantChannels} vc
    JOIN ${productVariants} pv ON pv."id" = vc."variant_id"
    WHERE pv."public_id" = ${variantPublicId} AND vc."channel_id" = ${channelId})`
}

function copyStatement(
  target: SyncChannelCandidate,
  item: SyncPriceItem,
  guard: SQL,
  now: number,
): AtomicStatement {
  const variantId = variantIdByPublicId(item.variantPublicId)
  const upsert = guardedInsertStatement(
    prices,
    {
      priceListId: target.priceListId,
      variantId,
      minQty: item.minQty,
      amount: item.amount,
      compareAtAmount: item.compareAtAmount,
      currency: sql`SELECT ${priceLists.currency} FROM ${priceLists} WHERE ${priceLists.id} = ${target.priceListId}`,
      createdAt: now,
      updatedAt: now,
    },
    guard,
  )
  return {
    ...upsert,
    sql: `${upsert.sql} on conflict ("price_list_id", "variant_id", "min_qty") do update set
      "amount" = excluded."amount", "compare_at_amount" = excluded."compare_at_amount",
      "currency" = excluded."currency", "updated_at" = excluded."updated_at"`,
  }
}

export type SyncStatementsResult = {
  statements: AtomicStatement[]
  purgeTags: string[]
}

/**
 * Statement builder for one already-validated write batch. Returns copy upserts, per-variant reindex
 * jobs (guarded, same pattern as the main write) and one audit row per target channel. The caller
 * appends these to the same `atomic()` batch as the source write, so it is all-or-nothing.
 */
export function buildSyncStatements(input: {
  db: Db
  source: SyncSourceList
  candidates: readonly SyncChannelCandidate[]
  items: readonly SyncPriceItem[]
  assignments: ReadonlyMap<string, ReadonlySet<number>>
  actor: AuditActor
  now: number
  requestId?: string
}): SyncStatementsResult {
  const statements: AtomicStatement[] = []
  const perChannelCount = new Map<number, number>()
  const targetsByChannel = new Map<number, SyncChannelCandidate>()

  for (const item of input.items) {
    const assigned = input.assignments.get(item.variantPublicId) ?? new Set<number>()
    for (const target of pickTargets(input.candidates, assigned)) {
      const guard = and(
        targetExistsGuard(target, input.source.currency),
        variantExistsGuard(item.variantPublicId),
        assignmentGuard(item.variantPublicId, target.channelId),
      ) as SQL
      statements.push(copyStatement(target, item, guard, input.now))
      statements.push(
        reindexForVariantStatement(
          variantIdByPublicId(item.variantPublicId),
          input.now,
          guard,
          input.requestId,
        ),
      )
      perChannelCount.set(target.channelId, (perChannelCount.get(target.channelId) ?? 0) + 1)
      targetsByChannel.set(target.channelId, target)
    }
  }

  for (const [channelId, count] of perChannelCount) {
    const target = targetsByChannel.get(channelId)
    if (!target) continue
    statements.push(
      auditStatement(
        input.db,
        {
          actor: input.actor,
          action: "prices:write",
          entityType: "price_list",
          entityPublicId: target.priceListPublicId,
          channelId,
          after: { syncedFrom: input.source.publicId, items: count },
          requestId: input.requestId,
        },
        input.now,
        targetExistsGuard(target, input.source.currency),
      ),
    )
  }

  return {
    statements,
    purgeTags: [...targetsByChannel.values()].map((t) => `pl:${t.priceListPublicId}`),
  }
}
