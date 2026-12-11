// Facet filters and sorting shared by the storefront collection and search pages. Pure functions
// only: no Astro, no I/O. Unknown or malformed values are ignored so a hand-edited URL never errors.

/** Sorts the catalog list accepts; `default` means "no explicit sort". */
export type CatalogSort = "default" | "name" | "newest" | "price"

export const SORT_OPTIONS: readonly { value: CatalogSort; label: string }[] = [
  { value: "default", label: "Featured" },
  { value: "name", label: "Name" },
  { value: "newest", label: "Newest" },
  { value: "price", label: "Price" },
]

const FACET_REF = /^[a-z0-9_-]{1,64}:[a-z0-9_-]{1,64}$/i
const MAX_FACETS = 10

/** Parsed, validated filters. `sort` is a non-default sort or `null`. */
export type CatalogFilters = {
  /** `facetCode:valueCode`, in URL order, deduplicated. */
  facets: string[]
  sort: Exclude<CatalogSort, "default"> | null
}

export function emptyCatalogFilters(): CatalogFilters {
  return { facets: [], sort: null }
}

/** Keep only well-formed, distinct facet refs, capped at the API's maximum. */
export function parseFacets(values: Iterable<string>): string[] {
  const out: string[] = []
  for (const raw of values) {
    const ref = raw.trim()
    if (!FACET_REF.test(ref) || out.includes(ref)) continue
    if (out.length >= MAX_FACETS) break
    out.push(ref)
  }
  return out
}

/** A known non-default sort, or `null` for `default`, an unknown value or an absent one. */
export function parseSort(raw: string | null): Exclude<CatalogSort, "default"> | null {
  return raw === "name" || raw === "newest" || raw === "price" ? raw : null
}

/** Read `facet` (repeated) and `sort` from a query string, ignoring everything else. */
export function parseCatalogFilters(params: URLSearchParams): CatalogFilters {
  return { facets: parseFacets(params.getAll("facet")), sort: parseSort(params.get("sort")) }
}

/** True when a request narrows or reorders the default listing. */
export function hasCatalogFilters(filters: CatalogFilters): boolean {
  return filters.facets.length > 0 || filters.sort !== null
}

/** Filters and an optional (already validated) cursor, as a query string without `?`. */
export function catalogFilterQuery(filters: CatalogFilters, cursor?: string | null): string {
  const params = new URLSearchParams()
  for (const ref of filters.facets) params.append("facet", ref)
  if (filters.sort) params.set("sort", filters.sort)
  if (cursor) params.set("page", cursor)
  return params.toString()
}

/**
 * `basePath` plus the current filters and cursor. An existing query on `basePath` (for example
 * `?q=term` on search) is kept, but any old `facet`, `sort` or `page` is replaced. Callers that pass
 * no cursor drop the page, which is what a filter change should do.
 */
export function withCatalogFilters(
  basePath: string,
  filters: CatalogFilters,
  cursor?: string | null,
): string {
  const index = basePath.indexOf("?")
  const path = index >= 0 ? basePath.slice(0, index) : basePath
  const params = index >= 0 ? new URLSearchParams(basePath.slice(index + 1)) : new URLSearchParams()
  params.delete("facet")
  params.delete("sort")
  params.delete("page")
  for (const ref of filters.facets) params.append("facet", ref)
  if (filters.sort) params.set("sort", filters.sort)
  if (cursor) params.set("page", cursor)
  const query = params.toString()
  return query.length > 0 ? `${path}?${query}` : path
}

/** Robots value for a page: filtered/sorted views are kept out of the index. */
export function filteredRobots(
  robots: string | null | undefined,
  filters: CatalogFilters,
): string | null {
  return hasCatalogFilters(filters) ? "noindex,follow" : (robots ?? null)
}

/** Human-readable label for a code such as `light-blue` → `Light blue`. */
export function facetLabel(code: string): string {
  const words = code.replace(/[_-]+/g, " ").trim()
  if (words.length === 0) return code
  return words.charAt(0).toUpperCase() + words.slice(1)
}

export type FacetCount = { facet: string; value: string; count: number }
export type FacetOption = {
  /** `facetCode:valueCode`, the form value and the URL parameter. */
  ref: string
  value: string
  label: string
  count: number
  checked: boolean
}
export type FacetGroup = { code: string; label: string; options: FacetOption[] }

/**
 * Turn the flat count rows into one group per facet code. Values selected in the URL stay visible
 * with a zero count even when the current filters exclude them, so the checkbox stays checked.
 */
export function groupFacets(
  items: readonly FacetCount[],
  selected: readonly string[],
): FacetGroup[] {
  const groups = new Map<string, Map<string, number>>()
  const add = (facet: string, value: string, count: number) => {
    let values = groups.get(facet)
    if (!values) {
      values = new Map()
      groups.set(facet, values)
    }
    values.set(value, (values.get(value) ?? 0) + count)
  }
  for (const item of items) {
    if (!/^[a-z0-9_-]{1,64}$/i.test(item.facet) || !/^[a-z0-9_-]{1,64}$/i.test(item.value)) continue
    add(item.facet, item.value, Math.max(0, Math.trunc(item.count)))
  }
  const selectedSet = new Set(selected)
  for (const ref of selected) {
    const separator = ref.indexOf(":")
    if (separator <= 0) continue
    add(ref.slice(0, separator), ref.slice(separator + 1), 0)
  }
  return [...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([code, values]) => ({
      code,
      label: facetLabel(code),
      options: [...values.entries()]
        .sort(([a], [b]) => facetLabel(a).localeCompare(facetLabel(b)) || a.localeCompare(b))
        .map(([value, count]) => {
          const ref = `${code}:${value}`
          return {
            ref,
            value,
            label: facetLabel(value),
            count,
            checked: selectedSet.has(ref),
          }
        }),
    }))
}
