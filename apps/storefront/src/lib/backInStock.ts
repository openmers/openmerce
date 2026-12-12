import { RpcError } from "@openmers/contract/client"
import { createShopApi, getChannelInfo, type ShopClient } from "./api"
import { ownValue } from "./ownValue"
import { buildPath, parsePath } from "./routes"
import { copyResponseCookies, type VisitorContext, visitorFrom } from "./visitor"

// JS-free "notify me when back in stock": an out-of-stock variant row on the product page carries a
// plain form POST; the handler subscribes and redirects back with a notice code.

/** `null` hides the form (app disabled); `email` pre-fills it for a signed-in customer. */
export type BackInStockModel = { email: string; notice: string | null }

const ACTION = "back-in-stock"

const NOTICES: Record<string, string> = {
  subscribed: "Thanks, we will e-mail you when it is back in stock.",
  available: "Good news: this item is available now.",
  invalid: "Please enter a valid e-mail address.",
  rate: "Too many requests for now, please try again later.",
  failed: "We could not save your request. Please try again.",
}

function isCode(error: unknown, code: string): boolean {
  return error instanceof RpcError && error.code === code
}

/** Only redirect codes travel in the URL, so a crafted link can never write the notice text. */
export function backInStockNotice(searchParams: URLSearchParams): string | null {
  return ownValue(NOTICES, searchParams.get("stock") ?? "") ?? null
}

export async function loadBackInStock(
  api: ShopClient,
  searchParams: URLSearchParams,
): Promise<BackInStockModel | null> {
  try {
    const { email } = await api.backInStock.status()
    return { email: email ?? "", notice: backInStockNotice(searchParams) }
  } catch (error) {
    if (isCode(error, "APP_DISABLED")) return null
    throw error
  }
}

function field(formData: FormData, name: string): string {
  const value = formData.get(name)
  return typeof value === "string" ? value.trim() : ""
}

/** Runs one sign-up and returns the redirect target; `null` when the form is not ours. */
export async function runBackInStockAction(
  formData: FormData,
  api: ShopClient,
  productPath: string,
): Promise<string | null> {
  if (field(formData, "action") !== ACTION) return null
  const variantId = field(formData, "variantId")
  const email = field(formData, "email")
  if (!variantId || !email) return `${productPath}?stock=invalid`
  try {
    await api.backInStock.subscribe({ variantId, email })
    return `${productPath}?stock=subscribed`
  } catch (error) {
    if (isCode(error, "ALREADY_AVAILABLE") || isCode(error, "CONFLICT")) {
      return `${productPath}?stock=available`
    }
    if (isCode(error, "INVALID_INPUT") || isCode(error, "BAD_REQUEST")) {
      return `${productPath}?stock=invalid`
    }
    if (isCode(error, "RATE_LIMITED")) return `${productPath}?stock=rate`
    if (isCode(error, "APP_DISABLED") || isCode(error, "NOT_FOUND")) return productPath
    return `${productPath}?stock=failed`
  }
}

export type ProductPostContext = VisitorContext & {
  request: { method: string; headers: Headers; formData: () => Promise<FormData> }
  url: URL
}

/** Intercepts a back-in-stock POST to a product page (303 back); `null` lets other handlers run. */
export async function handleBackInStockPost(
  context: ProductPostContext,
  formData: FormData,
): Promise<Response | null> {
  if (context.request.method !== "POST" || field(formData, "action") !== ACTION) return null
  const info = await getChannelInfo()
  const parsed = parsePath(context.url.pathname, {
    defaultLang: info.defaultLang,
    langs: info.langs,
  })
  if (!parsed || "redirect" in parsed || parsed.section !== "products" || !parsed.slug) return null

  const visitor = visitorFrom(context)
  const productPath = buildPath(
    { lang: parsed.lang, section: "products", slug: parsed.slug },
    info.defaultLang,
  )
  const location = await runBackInStockAction(
    formData,
    createShopApi(parsed.lang, visitor),
    productPath,
  )
  const headers = new Headers({ location: location ?? productPath, "cache-control": "no-store" })
  copyResponseCookies(visitor, headers)
  return new Response(null, { status: 303, headers })
}
