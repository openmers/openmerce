import { type SQL, sql } from "drizzle-orm"
import { type AtomicStatement, sqlStatement } from "../../../platform"
import { toMatchQuery } from "../text/fold"
import { existsFilter, type FilterInput, type MatchFilter, resolveFilters } from "./filters"
import type { CatalogSort } from "./listFiltered"
import {
  CARD_COLUMNS,
  type CatalogIndexCtx,
  type CatalogPage,
  type Cursor,
  decodeCursor,
  pageSize,
  toPage,
} from "./shared"

export type SearchInput = FilterInput & {
  q: string
  /** `default` keeps relevance order; named sorts use a keyset cursor like the list. */
  sort?: CatalogSort
  cursor?: string
  limit?: number
}

/** Deepest result reachable by paging; relevance pages past it are not useful. */
export const SEARCH_MAX_OFFSET = 1000

const SORT_KEY = {
  name: { column: sql.raw("ci.sort_name"), desc: false },
  newest: { column: sql.raw("ci.created_at"), desc: true },
  price: { column: sql.raw("ci.price_min"), desc: false },
} as const

/** Same keyset predicate as the filtered list, over the search hits only. */
function keyset(sort: Exclude<CatalogSort, "default">, cursor: Cursor | undefined): SQL {
  if (!cursor) return sql``
  const { column, desc } = SORT_KEY[sort]
  return desc
    ? sql` AND (${column}, ci.variant_id) < (${cursor[1]}, ${cursor[2]})`
    : sql` AND (${column}, ci.variant_id) > (${cursor[1]}, ${cursor[2]})`
}

/** `catalog_fts` has one row per product (its `group_first` card), addressed by `catalog_index` rowid. */
function matchExists(match: string): SQL {
  return sql`EXISTS (SELECT 1 FROM catalog_fts
    WHERE catalog_fts.rowid = ci.rowid AND catalog_fts MATCH ${match})`
}

function filterList(filters: readonly MatchFilter[]): SQL {
  return sql.join(filters.map((f) => sql` AND ${existsFilter(f)}`))
}

/** Relevance order: `bm25` best first; the cursor carries the offset because the rank is not a key. */
export function searchQuery(input: {
  channelId: number
  lang: string
  match: string
  filters?: readonly MatchFilter[]
  offset: number
  limit: number
}): AtomicStatement {
  return sqlStatement(sql`SELECT ${CARD_COLUMNS}, NULL AS k FROM catalog_fts
    JOIN catalog_index ci ON ci.rowid = catalog_fts.rowid
    WHERE catalog_fts MATCH ${input.match} AND ci.channel_id = ${input.channelId}
      AND ci.lang = ${input.lang}${filterList(input.filters ?? [])}
    ORDER BY catalog_fts.rank, ci.variant_id LIMIT ${input.limit + 1} OFFSET ${input.offset}`)
}

/** Named sort: walks the matching `catalog_index` sort index and keeps only FTS hits. */
function sortedQuery(input: {
  channelId: number
  lang: string
  match: string
  filters: readonly MatchFilter[]
  sort: Exclude<CatalogSort, "default">
  cursor?: Cursor
  limit: number
}): AtomicStatement {
  const { column, desc } = SORT_KEY[input.sort]
  // unpriced cards are left out of the price sort (they cannot be sold, 01-kanallar no_price)
  const priced = input.sort === "price" ? sql` AND ci.price_min IS NOT NULL` : sql``
  const order = desc ? sql`${column} DESC, ci.variant_id DESC` : sql`${column}, ci.variant_id`
  return sqlStatement(sql`SELECT ${CARD_COLUMNS}, ${column} AS k FROM catalog_index ci
    WHERE ci.channel_id = ${input.channelId} AND ci.lang = ${input.lang}
      AND ${matchExists(input.match)}${priced}${keyset(input.sort, input.cursor)}${filterList(input.filters)}
    ORDER BY ${order} LIMIT ${input.limit + 1}`)
}

/** Search over the read model: FTS5 folded prefix terms, optional filters, relevance or a named sort. */
export async function search(ctx: CatalogIndexCtx, input: SearchInput): Promise<CatalogPage> {
  const match = toMatchQuery(input.q, ctx.lang)
  if (!match) return { items: [], nextCursor: null }
  const filters = await resolveFilters(ctx, input)
  if (!filters) return { items: [], nextCursor: null }
  const limit = pageSize(input.limit)
  const sort = input.sort ?? "default"

  if (sort === "default") {
    const cursor = input.cursor ? decodeCursor(input.cursor, "search") : undefined
    const offset = cursor ? Number(cursor[1]) : 0
    if (!Number.isSafeInteger(offset) || offset < 0 || offset > SEARCH_MAX_OFFSET) {
      return { items: [], nextCursor: null }
    }
    const [rows = []] = await ctx.platform.batch([
      searchQuery({
        channelId: ctx.channel.id,
        lang: ctx.lang,
        match,
        filters,
        offset,
        limit,
      }),
    ])
    return toPage(ctx.platform.storage, rows, limit, (row) => [
      "search",
      offset + limit,
      Number(row.v),
    ])
  }

  const cursor = input.cursor ? decodeCursor(input.cursor, sort) : undefined
  const [rows = []] = await ctx.platform.batch([
    sortedQuery({
      channelId: ctx.channel.id,
      lang: ctx.lang,
      match,
      filters,
      sort,
      cursor,
      limit,
    }),
  ])
  return toPage(ctx.platform.storage, rows, limit, (row) => [
    sort,
    (row.k as string | number | null) ?? null,
    Number(row.v),
  ])
}
