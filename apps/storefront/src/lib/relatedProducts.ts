import type { ShopClient } from "./api"
import { type CardModel, toCard } from "./present"

// Related products (SIRA 234): up to four other products from the product's first collection on the
// product page. One collection-list read, no client JS; a failed read simply renders nothing.

export const RELATED_LIMIT = 4

type ListedProduct = Awaited<ReturnType<ShopClient["catalog"]["list"]>>["items"][number]

/** Keep the list order, drop the product itself, cap at the limit. Pure: no I/O. */
export function selectRelated(
  items: readonly ListedProduct[],
  productId: string | null | undefined,
): ListedProduct[] {
  const out: ListedProduct[] = []
  for (const item of items) {
    if (item.product === productId) continue
    out.push(item)
    if (out.length === RELATED_LIMIT) break
  }
  return out
}

/**
 * Up to four cards from the first collection, excluding the product itself. One list read with a spare
 * slot so dropping the product still leaves four; no call when the product has no collection.
 */
export async function loadRelatedProducts(
  api: ShopClient,
  input: { productId: string | null | undefined; collection: string | null | undefined },
  lang: string,
  defaultLang: string,
): Promise<CardModel[]> {
  if (!input.collection) return []
  try {
    const { items } = await api.catalog.list({
      collection: input.collection,
      limit: RELATED_LIMIT + 1,
    })
    return selectRelated(items, input.productId).map((item) => toCard(item, lang, defaultLang))
  } catch {
    // Related products are decoration: a failed read must never break the product page.
    return []
  }
}
