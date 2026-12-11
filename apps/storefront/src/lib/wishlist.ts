import { RpcError } from "@openmers/contract/client"
import { accountPath } from "./accountRoutes"
import { createShopApi, getChannelInfo, type ShopClient } from "./api"
import { buildPath, parsePath } from "./routes"
import { copyResponseCookies, type VisitorContext, visitorFrom } from "./visitor"

// JS-free favourites (09-built-in-apps/03-favori-listesi): the product page toggles the
// product-level favourite, the account overview removes any saved row. Both actions are plain
// form POSTs; the middleware enforces the same origin check as the cart.

export type FavouriteModel = { productId: string; variantId: string | null }
export type WishlistToggleModel = { favourited: boolean; signedIn: boolean }

const DISABLED = "APP_DISABLED"
const UNAUTHENTICATED = "UNAUTHENTICATED"
const LIMIT_EXCEEDED = "LIMIT_EXCEEDED"

function isCode(error: unknown, code: string): boolean {
  return error instanceof RpcError && error.code === code
}

/** `null` when the app is off (or the visitor is signed out); the page then renders no list. */
export async function loadFavourites(api: ShopClient): Promise<FavouriteModel[] | null> {
  try {
    const { items } = await api.wishlist.list()
    return items.map(({ productId, variantId }) => ({ productId, variantId }))
  } catch (error) {
    if (isCode(error, DISABLED) || isCode(error, UNAUTHENTICATED)) return null
    throw error
  }
}

/**
 * Product-page toggle state; `null` hides the control when the app is off. A signed-out visitor gets
 * `signedIn: false` so the page links to sign-in instead of offering the form.
 */
export async function loadWishlistToggle(
  api: ShopClient,
  productId: string | null | undefined,
): Promise<WishlistToggleModel | null> {
  if (!productId) return null
  try {
    const { items } = await api.wishlist.list()
    return {
      favourited: items.some((item) => item.productId === productId && item.variantId === null),
      signedIn: true,
    }
  } catch (error) {
    if (isCode(error, DISABLED)) return null
    if (isCode(error, UNAUTHENTICATED)) return { favourited: false, signedIn: false }
    throw error
  }
}

type WishlistForm = { intent: "add" | "remove"; productId: string; variantId?: string }

function field(formData: FormData, name: string): string {
  const value = formData.get(name)
  return typeof value === "string" ? value.trim() : ""
}

function wishlistForm(formData: FormData): WishlistForm | null {
  const action = field(formData, "action")
  if (action !== "add" && action !== "remove") return null
  const productId = field(formData, "productId")
  if (!productId) return null
  const variantId = field(formData, "variantId")
  return { intent: action, productId, ...(variantId ? { variantId } : {}) }
}

export type WishlistActionContext = { productPath: string; signInPath: string }

/** Runs one add/remove action and returns the redirect target. */
export async function runWishlistAction(
  formData: FormData,
  api: ShopClient,
  context: WishlistActionContext,
): Promise<string> {
  const form = wishlistForm(formData)
  if (!form) return context.productPath
  const ref = { productId: form.productId, variantId: form.variantId }
  try {
    if (form.intent === "add") await api.wishlist.add(ref)
    else await api.wishlist.remove(ref)
    return context.productPath
  } catch (error) {
    if (isCode(error, UNAUTHENTICATED)) return context.signInPath
    if (isCode(error, LIMIT_EXCEEDED)) return `${context.productPath}?wishlist=limit`
    if (isCode(error, DISABLED)) return context.productPath
    return `${context.productPath}?wishlist=failed`
  }
}

export type ProductPostContext = VisitorContext & {
  request: { method: string; headers: Headers; formData: () => Promise<FormData> }
  url: URL
}

/**
 * Intercepts a POST to a product page, runs the favourite action and redirects back with 303.
 * `formData` is the already-read body when another handler on the same page shares the read.
 * Returns `null` for every other request so the page renders normally.
 */
export async function handleWishlistPost(
  context: ProductPostContext,
  sharedFormData?: FormData,
): Promise<Response | null> {
  if (context.request.method !== "POST") return null
  const info = await getChannelInfo()
  const parsed = parsePath(context.url.pathname, {
    defaultLang: info.defaultLang,
    langs: info.langs,
  })
  if (!parsed || "redirect" in parsed || parsed.section !== "products" || !parsed.slug) return null

  const visitor = visitorFrom(context)
  const api = createShopApi(parsed.lang, visitor)
  const productPath = buildPath(
    { lang: parsed.lang, section: "products", slug: parsed.slug },
    info.defaultLang,
  )
  const formData = sharedFormData ?? (await context.request.formData())
  const location = await runWishlistAction(formData, api, {
    productPath,
    signInPath: accountPath(parsed.lang, info.defaultLang, "signIn"),
  })
  const headers = new Headers({ location, "cache-control": "no-store" })
  copyResponseCookies(visitor, headers)
  return new Response(null, { status: 303, headers })
}
