import { validCursor } from "./accountOrders"
import { type ChannelInfo, createShopApi, getChannelInfo } from "./api"
import {
  type CatalogFilters,
  type FacetGroup,
  groupFacets,
  hasCatalogFilters,
  parseCatalogFilters,
  withCatalogFilters,
} from "./catalogFilters"
import type { CardModel } from "./present"
import { loadRatedCards } from "./ratings"

// Server-rendered product search (`/search?q=...`). No client JavaScript: a GET form submits the
// query plus facet and sort filters, the page reads the catalog search procedure and renders the
// shared product card grid.

/** Longest query the contract accepts; longer input is cut so a pasted string cannot 400. */
const MAX_QUERY = 200
const PAGE_SIZE = 24

/** Trimmed query from the URL, or an empty string when absent. */
export function searchQuery(url: URL): string {
  return (url.searchParams.get("q") ?? "").trim().slice(0, MAX_QUERY)
}

/** `/search` for the default language, `/{lang}/search` otherwise (the word is never localized). */
export function searchPath(lang: string, defaultLang: string): string {
  const prefix = lang.toLowerCase() === defaultLang.toLowerCase() ? "" : `/${lang}`
  return `${prefix}/search`
}

/** Search URL carrying the query and, when present, the cursor as `page`. */
export function searchResultsPath(
  lang: string,
  defaultLang: string,
  query: string,
  cursor?: string,
): string {
  const params = new URLSearchParams()
  if (query.length > 0) params.set("q", query)
  if (cursor) params.set("page", cursor)
  const search = params.toString()
  return search.length > 0
    ? `${searchPath(lang, defaultLang)}?${search}`
    : searchPath(lang, defaultLang)
}

export type SearchLangResult = { lang: string } | { redirect: true } | null

/**
 * Resolve the language for a search page. An unknown prefix is `null` (404); the default
 * language's prefix redirects to the prefix-less URL; otherwise the channel's casing is kept.
 */
export function resolveSearchLang(
  langParam: string | undefined,
  info: Pick<ChannelInfo, "defaultLang" | "langs">,
): SearchLangResult {
  if (langParam === undefined) return { lang: info.defaultLang }
  const wanted = langParam.toLowerCase()
  const match = info.langs.find((candidate) => candidate.toLowerCase() === wanted)
  if (!match) return null
  if (match.toLowerCase() === info.defaultLang.toLowerCase()) return { redirect: true }
  return { lang: match }
}

export type SearchPageContext = {
  url: URL
  params: Record<string, string | undefined>
  response: { status: number; headers: Headers }
}

export type SearchProps = {
  lang: string
  defaultLang: string
  canonicalPath: string
  title: string
  description: string
  actionPath: string
  query: string
  cards: CardModel[]
  nextPagePath?: string
  filters: CatalogFilters
  facets: FacetGroup[]
}

export type SearchPageResult =
  | { response: Response }
  | { view: "missing"; lang: string; defaultLang: string }
  | { view: "search"; props: SearchProps }

/** Language guard + filtered and sorted catalog search for the shared search page. */
export async function handleSearchPage(Astro: SearchPageContext): Promise<SearchPageResult> {
  const info = await getChannelInfo()
  const resolved = resolveSearchLang(Astro.params.lang, info)
  if (resolved === null) {
    Astro.response.status = 404
    return { view: "missing", lang: info.defaultLang, defaultLang: info.defaultLang }
  }
  if ("redirect" in resolved) {
    const target = searchResultsPath(info.defaultLang, info.defaultLang, searchQuery(Astro.url))
    return { response: new Response(null, { status: 301, headers: { location: target } }) }
  }

  const lang = resolved.lang
  const defaultLang = info.defaultLang
  const query = searchQuery(Astro.url)
  const actionPath = searchPath(lang, defaultLang)
  const filters = parseCatalogFilters(Astro.url.searchParams)
  const api = createShopApi(lang)
  let cards: CardModel[] = []
  let nextPagePath: string | undefined
  let facets: FacetGroup[] = []

  // Counts follow the query and the selected facets, so the form shows the same offer as the result.
  const countsInput = {
    ...(query.length > 0 ? { q: query } : {}),
    ...(filters.facets.length > 0 ? { facets: filters.facets } : {}),
  }

  if (query.length > 0) {
    // A malformed cursor falls back to the first page instead of an API error.
    const page = validCursor(Astro.url.searchParams.get("page"))
    const [result, counts] = await Promise.all([
      api.catalog.search({
        q: query,
        ...(filters.facets.length > 0 ? { facets: filters.facets } : {}),
        ...(filters.sort ? { sort: filters.sort } : {}),
        cursor: page,
        limit: PAGE_SIZE,
      }),
      api.catalog.facets(countsInput),
    ])
    cards = await loadRatedCards(api, result.items, lang, defaultLang)
    facets = groupFacets(counts.items, filters.facets)
    if (result.nextCursor) {
      nextPagePath = withCatalogFilters(
        searchResultsPath(lang, defaultLang, query),
        filters,
        result.nextCursor,
      )
    }
  } else if (hasCatalogFilters(filters)) {
    // Filter options are still useful before a term is typed, so the form can be filled in.
    facets = groupFacets((await api.catalog.facets(countsInput)).items, filters.facets)
  }

  return {
    view: "search",
    props: {
      lang,
      defaultLang,
      // The canonical target is the query-only page: filters and sorting never change it.
      canonicalPath: searchResultsPath(lang, defaultLang, query),
      title: query.length > 0 ? `Search: ${query}` : "Search",
      description: "Search the store catalog.",
      actionPath,
      query,
      cards,
      nextPagePath,
      filters,
      facets,
    },
  }
}
