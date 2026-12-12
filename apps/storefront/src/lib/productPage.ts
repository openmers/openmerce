import { RpcError } from "@openmers/contract/client"
import { createShopApi } from "./api"
import { type BackInStockModel, handleBackInStockPost, loadBackInStock } from "./backInStock"
import { type CardModel, type ProductModel, toProduct } from "./present"
import { loadRelatedProducts } from "./relatedProducts"
import {
  handleReviewPost,
  loadProductReviews,
  type ProductPostContext,
  parseReviewCursor,
  type ReviewsModel,
  reviewNotice,
} from "./reviews"
import { type Alternate, buildPath } from "./routes"
import { copyResponseCookies, type VisitorContext, visitorFrom } from "./visitor"
import { handleWishlistPost, loadWishlistToggle, type WishlistToggleModel } from "./wishlist"

// Product page loading, extracted from the catch-all route so the page stays under the file-size
// limit. It also resolves the favourites toggle, reviews and the back-in-stock form; `null` means
// the app is off.

export type ProductPageModel = {
  product: ProductModel
  title: string
  description: string
  alternates: Alternate[]
  wishlist: WishlistToggleModel | null
  reviews: ReviewsModel | null
  backInStock: BackInStockModel | null
  related: CardModel[]
}

export type ProductPageResult = ProductPageModel | { redirect: string } | null

export type ProductPageContext = VisitorContext & {
  response: { headers: Headers }
  url: URL
}

const sameLang = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()

export async function loadProductPage(
  context: ProductPageContext,
  input: { lang: string; defaultLang: string; slug: string },
): Promise<ProductPageResult> {
  const visitor = visitorFrom(context)
  const api = createShopApi(input.lang, visitor)
  const data = await api.catalog.product({ slug: input.slug }).then(
    (res) => res.product,
    (error: unknown) => {
      if (error instanceof RpcError && error.code === "NOT_FOUND") return null
      throw error
    },
  )
  if (!data) {
    // A renamed product keeps its old URL alive with a permanent redirect to the current slug.
    const resolved = await api.catalog.resolveSlug({ slug: input.slug }).catch(() => null)
    if (!resolved || resolved.slug === input.slug) return null
    return {
      redirect: buildPath(
        { lang: input.lang, section: "products", slug: resolved.slug },
        input.defaultLang,
      ),
    }
  }

  const product = toProduct(data, input.lang)
  const canonicalPath = buildPath(
    { lang: input.lang, section: "products", slug: input.slug },
    input.defaultLang,
  )
  const alternates = product.hreflang.map((entry) => ({
    lang: entry.lang,
    path: buildPath({ lang: entry.lang, section: "products", slug: entry.slug }, input.defaultLang),
  }))
  if (!alternates.some((entry) => sameLang(entry.lang, input.lang))) {
    alternates.push({ lang: input.lang, path: canonicalPath })
  }
  const wishlist = await loadWishlistToggle(api, product.id)
  // First channel-visible collection; one list read, the product itself is dropped inside.
  const related = await loadRelatedProducts(
    api,
    { productId: product.id, collection: product.collections[0] ?? null },
    input.lang,
    input.defaultLang,
  )
  const reviewsBase = await loadProductReviews(
    api,
    product.id,
    parseReviewCursor(context.url.searchParams.get("reviews")),
    input.lang,
  )
  const reviews = reviewsBase
    ? { ...reviewsBase, notice: reviewNotice(context.url.searchParams) }
    : null
  // Only an out-of-stock variant shows the form, so a fully stocked product skips the read.
  const backInStock = product.variants.some((v) => !v.inStock)
    ? await loadBackInStock(api, context.url.searchParams)
    : null
  copyResponseCookies(visitor, context.response.headers)
  return {
    product,
    title: product.seo.title?.trim() || product.title,
    description: product.seo.description?.trim() || product.title,
    alternates,
    wishlist,
    reviews,
    backInStock,
    related,
  }
}

/**
 * Product pages multiplex several forms on one POST: the body is read once and shared. The
 * favourites handler goes last because it answers every remaining product-page POST.
 */
export async function handleProductPost(context: ProductPostContext): Promise<Response | null> {
  if (context.request.method !== "POST") return null
  const form = await context.request.formData().catch(() => null)
  if (!form) return null
  return (
    (await handleReviewPost(context, form)) ??
    (await handleBackInStockPost(context, form)) ??
    (await handleWishlistPost(context, form))
  )
}
