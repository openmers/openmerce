import type { ShopClient } from "./api"
import { type CardModel, toCard } from "./present"

// Listing-card stars (SIRA 228): one batched read per page of cards, never one call per product.
// A disabled reviews app is not an error here; the cards simply render without stars.

const MAX_IDS = 100

export type CardRating = { count: number; average: number }

/** Accessible label for the stars, e.g. "4.5 out of 5, 12 reviews". */
export function ratingLabel(rating: CardRating): string {
  const reviews = rating.count === 1 ? "review" : "reviews"
  return `${rating.average} out of 5, ${rating.count} ${reviews}`
}

/** One listing page's cards, each carrying its batched rating summary. */
export async function loadRatedCards(
  api: ShopClient,
  items: readonly Parameters<typeof toCard>[0][],
  lang: string,
  defaultLang: string,
): Promise<CardModel[]> {
  const ratings = await loadRatingSummaries(
    api,
    items.map((item) => item.product),
  )
  return items.map((item) => toCard(item, lang, defaultLang, ratings.get(item.product) ?? null))
}

/** Approved rating summaries keyed by product public id; empty when the app is off. */
export async function loadRatingSummaries(
  api: ShopClient,
  productIds: readonly string[],
): Promise<Map<string, CardRating>> {
  const ids = [...new Set(productIds.filter((id) => id.length > 0))].slice(0, MAX_IDS)
  if (ids.length === 0) return new Map()
  try {
    const { items } = await api.reviews.summaries({ productIds: ids })
    return new Map(
      items.flatMap((item) =>
        item.count > 0 && item.average !== null
          ? ([[item.productId, { count: item.count, average: item.average }]] as const)
          : [],
      ),
    )
  } catch {
    // Stars are decoration: a failed read must never break the listing page.
    return new Map()
  }
}
