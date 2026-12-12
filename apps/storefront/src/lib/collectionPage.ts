import { validCursor } from "./accountOrders"
import type { ShopClient } from "./api"
import {
  type CatalogFilters,
  type FacetGroup,
  groupFacets,
  parseCatalogFilters,
  withCatalogFilters,
} from "./catalogFilters"
import { type CardModel, type CollectionModel, toCollection } from "./present"
import { loadRatedCards } from "./ratings"
import { type Alternate, buildPath } from "./routes"

// Collection listing glue for the collection route: read the URL filters, fetch one filtered and
// sorted page plus the facet counts, and build the metadata and next-page link the page renders.

export type CollectionPageData = {
  collection: CollectionModel
  cards: CardModel[]
  filters: CatalogFilters
  facets: FacetGroup[]
  nextPagePath?: string
  title: string
  description: string
  alternates: Alternate[]
}

const PAGE_SIZE = 24
const sameLang = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()

/** Load one collection page and its metadata. `basePath` is the unfiltered collection URL. */
export async function loadCollectionPage(
  api: ShopClient,
  data: Parameters<typeof toCollection>[0],
  lang: string,
  defaultLang: string,
  basePath: string,
  url: URL,
): Promise<CollectionPageData> {
  const filters = parseCatalogFilters(url.searchParams)
  const facetInput = {
    collection: data.publicId,
    ...(filters.facets.length > 0 ? { facets: filters.facets } : {}),
  }
  const [list, counts] = await Promise.all([
    api.catalog.list({
      ...facetInput,
      // A malformed cursor falls back to the first page instead of an API error.
      cursor: validCursor(url.searchParams.get("page")),
      limit: PAGE_SIZE,
      ...(filters.sort ? { sort: filters.sort } : {}),
    }),
    api.catalog.facets(facetInput),
  ])
  const cards = await loadRatedCards(api, list.items, lang, defaultLang)
  const collection = toCollection(data, lang, defaultLang)
  const alternates = collection.hreflang.map((h) => ({
    lang: h.lang,
    path: buildPath({ lang: h.lang, section: "collections", slug: h.slug }, defaultLang),
  }))
  if (!alternates.some((a) => sameLang(a.lang, lang))) {
    alternates.push({ lang, path: basePath })
  }
  return {
    collection,
    cards,
    filters,
    facets: groupFacets(counts.items, filters.facets),
    nextPagePath: list.nextCursor
      ? withCatalogFilters(basePath, filters, list.nextCursor)
      : undefined,
    title: collection.seoTitle?.trim() || collection.title,
    description: collection.seoDescription?.trim() || collection.description || collection.title,
    alternates,
  }
}
