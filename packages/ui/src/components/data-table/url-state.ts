import type { DataTableFilteringState, DataTableSortingState } from "./types"

/** The slice of DataTable state that is safe to round-trip through the URL. */
export type DataTableUrlState = {
  filters: DataTableFilteringState
  sort: DataTableSortingState | null
  /** Free-text search. */
  search: string
  /** Cursor for cursor-based pagination; `null` means the first page. */
  cursor: string | null
}

const SEARCH_KEY = "q"
const SORT_KEY = "sort"
const SORT_DESC_KEY = "sortDesc"
const CURSOR_KEY = "cursor"
const FILTER_PREFIX = "filter."

/**
 * Filters are JSON encoded so arrays, numbers, booleans and date operators keep their type.
 * Keys are sorted to keep URLs stable across renders.
 */
export function serializeTableState(state: DataTableUrlState): URLSearchParams {
  const params = new URLSearchParams()
  if (state.search) params.set(SEARCH_KEY, state.search)
  if (state.sort?.id) {
    params.set(SORT_KEY, state.sort.id)
    if (state.sort.desc) params.set(SORT_DESC_KEY, "1")
  }
  if (state.cursor) params.set(CURSOR_KEY, state.cursor)
  for (const id of Object.keys(state.filters).sort()) {
    const value = state.filters[id]
    if (value === undefined) continue
    const encoded = JSON.stringify(value)
    if (encoded !== undefined) params.set(`${FILTER_PREFIX}${id}`, encoded)
  }
  return params
}

/** Unknown keys and malformed values are ignored; the result always has safe defaults. */
export function parseTableState(params: URLSearchParams): DataTableUrlState {
  const filters: DataTableFilteringState = {}
  for (const [key, raw] of params) {
    if (!key.startsWith(FILTER_PREFIX)) continue
    const id = key.slice(FILTER_PREFIX.length)
    if (!id) continue
    try {
      filters[id] = JSON.parse(raw)
    } catch {
      // Not JSON: leave the filter out rather than guessing its type.
    }
  }
  const sortId = params.get(SORT_KEY)
  return {
    filters,
    sort: sortId ? { id: sortId, desc: params.get(SORT_DESC_KEY) === "1" } : null,
    search: params.get(SEARCH_KEY) ?? "",
    cursor: params.get(CURSOR_KEY) || null,
  }
}
